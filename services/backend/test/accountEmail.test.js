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
mock('utils/redis', {});
mock('middleware/auth', { authenticate(req, res) { res.sendStatus(401); } });
mock('utils/db', { query: async () => {
    touched = true;
    return { rows: [{ id: 'fixture', password_hash: 'test-fixture', email: 'test@example.com', is_verified: false }] };
} });
mock('utils/notifications', {
    sendPasswordResetEmail: async (_, url) => { mail.push(url); },
    sendVerificationEmail: async (_, url) => { mail.push(url); }
});
process.env.SITE_URL = 'https://store.example.com/';
process.env.JWT_SECRET = 'test-fixture-session-only';
delete process.env.SMTP_USER;
delete process.env.SMTP_PASSWORD;
const app = express().use(express.json()).use('/api/auth', require('../src/routes/auth'));
const server = app.listen(0, '127.0.0.1');
const ready = once(server, 'listening');
after(() => server.close());
async function post(path) {
    await ready;
    return fetch('http://127.0.0.1:' + server.address().port + '/api/auth/' + path, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: 'test@example.com' })
    });
}

test('without account mail configuration we neither create users nor claim to have sent mail', async () => {
    for (const path of ['register', 'forgot-password', 'resend-verification']) {
        const response = await post(path);
        assert.equal(response.status, 503);
        assert.match((await response.json()).error, /temporarily unavailable/);
    }
    assert.equal(touched, false);
    assert.deepEqual(mail, []);
});

test('verification and password recovery links match the two storefront routes', async () => {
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
