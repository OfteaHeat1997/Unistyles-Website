const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const express = require('express');

function mock(name, exports) {
    const filename = require.resolve('../src/' + name);
    require.cache[filename] = { id: filename, filename, loaded: true, exports };
}
const mail = [];
let touched = false;
let smtpReady = false;
let failDelivery = false;
const registrations = new Map();
mock('services/mail', {
    available: async () => smtpReady,
    publicOrigin: () => 'https://store.example.com'
});
mock('utils/redis', {});
mock('middleware/auth', { authenticate(req, res) { res.sendStatus(401); } });
mock('utils/db', { query: async (sql, values) => {
    if (sql.includes('pg_attribute')) return { rows: [{ ready: true }] };
    touched = true;
    if (sql.includes('INSERT INTO users')) {
        assert.match(sql, /ON CONFLICT \(email\) DO NOTHING/);
        const [email, password_hash, first_name] = values;
        if (registrations.has(email)) return { rows: [] };
        const user = { id: 'new-user', email, password_hash, first_name };
        registrations.set(email, user);
        return { rows: [user] };
    }
    assert.match(sql, /SELECT .* FROM users/);
    if (values[0] === 'missing@example.com') return { rows: [] };
    return { rows: [{ id: 'fixture', password_hash: 'test-fixture', email: 'test@example.com', is_verified: false }] };
} });
mock('utils/notifications', {
    sendPasswordResetEmail: async (_, url) => { mail.push(url); },
    sendVerificationEmail: async (_, url) => {
        if (failDelivery) throw new Error('test failure');
        mail.push(url);
    }
});
process.env.SITE_URL = 'https://store.example.com/';
process.env.JWT_SECRET = 'test-fixture-session-only';
delete process.env.SMTP_USER;
delete process.env.SMTP_PASSWORD;
const app = express().use(express.json()).use('/api/auth', require('../src/routes/auth'));
const server = app.listen(0, '127.0.0.1');
const ready = once(server, 'listening');
after(() => server.close());
async function post(path, body = { email: 'test@example.com' }) {
    await ready;
    return fetch('http://127.0.0.1:' + server.address().port + '/api/auth/' + path, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body)
    });
}

test('without account mail configuration we neither create users nor claim to have sent mail', async () => {
    smtpReady = false;
    await ready;
    const response = await fetch('http://127.0.0.1:' + server.address().port + '/api/auth/availability');
    assert.deepEqual(await response.json(), { signIn: true, register: false, recovery: false });
    for (const path of ['register', 'forgot-password', 'resend-verification']) {
        const response = await post(path);
        assert.equal(response.status, 503);
        assert.match((await response.json()).error, /temporarily unavailable/);
    }
    assert.equal(touched, false);
    assert.deepEqual(mail, []);
});

test('verification and password recovery links match the two storefront routes', async () => {
    smtpReady = true;
    mail.length = 0;
    process.env.SMTP_USER = 'mock';
    process.env.SMTP_PASSWORD = 'mock';
    for (const path of ['resend-verification', 'forgot-password']) {
        const response = await post(path);
        assert.equal(response.status, 200);
        assert.ok((await response.json()).message);
    }
    assert.deepEqual(mail.map(url => new URL(url).pathname), ['/verify-email', '/reset-password']);
    assert.ok(mail.every(url => new URL(url).origin === 'https://store.example.com' && new URL(url).searchParams.has('token')));
});

test('account forms reject lists before querying an address or scheduling mail', async () => {
    smtpReady = true;
    touched = false;
    mail.length = 0;
    for (const path of ['register', 'login', 'forgot-password', 'resend-verification']) {
        const response = await post(path, { email: ['a@example.com', 'b@example.com'],
            firstName: 'Test', lastName: 'Account', password: 'LocalTest123!' });
        assert.equal(response.status, 400, path);
    }
    assert.equal(touched, false);
    assert.deepEqual(mail, []);
});

test('known and unknown email addresses receive identical reset and resend responses', async () => {
    smtpReady = true;
    for (const path of ['forgot-password', 'resend-verification']) {
        const known = await post(path);
        const unknown = await post(path, { email: 'missing@example.com' });
        assert.equal(known.status, unknown.status);
        assert.deepEqual(await known.json(), await unknown.json());
    }
});

test('failed verification mail preserves one account and duplicate registration never replaces its password', async () => {
    smtpReady = true;
    failDelivery = true;
    const body = { email: 'new@example.com', firstName: 'Test', lastName: 'Account', password: 'LocalTest123!' };
    try {
        const created = await post('register', body);
        assert.equal(created.status, 202);
        const stored = registrations.get(body.email);
        assert.ok(stored);
        const duplicate = await post('register', { ...body, password: 'DifferentTest456!' });
        assert.equal(duplicate.status, 202);
        assert.deepEqual(await created.json(), await duplicate.json());
        assert.equal(registrations.size, 1);
        assert.equal(registrations.get(body.email), stored);
    } finally { failDelivery = false; }
});
