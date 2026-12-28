const { test, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { AsyncLocalStorage } = require('node:async_hooks');
const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

process.env.JWT_SECRET = 'local-only-account-test-secret';
process.env.SMTP_USER = process.env.SMTP_PASSWORD = 'isolated-test';
process.env.SITE_URL = 'https://store.example.com';
const actor = new AsyncLocalStorage();
const sessions = new Map();
let user, recovery, offline;
function mock(name, exports) {
    const filename = require.resolve('../src/' + name);
    require.cache[filename] = { id: filename, filename, loaded: true, exports };
}
mock('utils/redis', {
    async set(k, value, ex, ttl, nx) {
        assert.equal(nx, 'NX');
        assert.equal(ex, 'EX');
        assert.ok(ttl > 0);
        if (sessions.has(k)) return null;
        sessions.set(k, value);
        return 'OK';
    },
    async get(k) {
        if (offline) throw Error('Simulated outage');
        return sessions.get(k) || null;
    },
    async del(k) {
        if (offline) throw Error('Simulated outage');
        sessions.delete(k);
    },
    async eval(script, count, k, previous, next) {
        if (sessions.get(k) !== previous) return 0;
        sessions.set(k, next);
        return 1;
    }
});
mock('utils/db', {
    actor,
    async query(sql, params) {
        if (sql.startsWith('UPDATE users SET password_hash')) {
            if (user.password_hash !== params[2]) return { rows: [] };
            assert.equal(params[1], user.id);
            user.password_hash = params[0];
            return { rows: [{ id: user.id }] };
        }
        if (sql.includes('AS logistics_role')) assert.equal(actor.getStore(), user.id);
        if (!sql.includes('FROM users')) throw Error('Unexpected query');
        return { rows: [ { ...user } ] };
    }
});
mock('services/mail', { available: async () => true, publicOrigin: () => 'https://store.example.com' });
mock('utils/notifications', { sendPasswordResetEmail: async (_, url) => { recovery = new URL(url).searchParams.get('token'); } });
const auth = require('../src/middleware/auth');
const app = express().use(express.json())
    .use('/auth', require('../src/routes/auth'))
    .use('/users', auth.authenticate, require('../src/routes/users'));
const server = app.listen(0, '127.0.0.1');
const ready = once(server, 'listening');
after(() => server.close());
const credentials = { email: 'account@example.com', password: 'TestPass1' };
beforeEach(() => {
    sessions.clear();
    offline = false;
    recovery = null;
    user = { id: 'test-account', is_verified: true, email: credentials.email, logistics_role: 'driver',
        password_hash: bcrypt.hashSync(credentials.password, 4) };
});
async function request(path, { method = 'POST', body, token, status = 200 } = {}) {
    await ready;
    const headers = { 'content-type': 'application/json' };
    if (token) headers.authorization = 'Bearer ' + token;
    const response = await fetch('http://127.0.0.1:' + server.address().port + path,
        { method, headers, body: body && JSON.stringify(body) });
    assert.equal(response.status, status);
    if (path.startsWith('/auth/')) assert.match(response.headers.get('cache-control'), /no-store/);
    return response.json();
}
const login = () => request('/auth/login', { body: credentials });
const me = (token, status = 200) => request('/auth/me', { method: 'GET', token, status });
const rotate = (refreshToken, status = 200) => request('/auth/refresh', { body: { refreshToken }, status });

test('login preserves logistics roles and serves a verified session only', async () => {
    await request('/auth/login', { body: { ...credentials, password: 'incorrect' }, status: 401 });
    user.is_verified = false;
    await request('/auth/login', { body: credentials, status: 403 });
    assert.equal(sessions.size, 0);
    user.is_verified = true;
    const session = await login();
    assert.equal(session.user.role, 'driver');
    assert.equal(session.expiresIn, 900);
    assert.equal((await me(session.token)).user.role, 'driver');
    await me(session.refreshToken, 401);
    await rotate(session.token, 401);
    user.is_verified = false;
    await me(session.token, 401);
});

test('each login is independent, a refresh rotates once and logout closes the selected session', async () => {
    const first = await login(), other = await login();
    assert.notEqual(first.token, other.token);
    const fresh = await rotate(first.refreshToken);
    assert.notEqual(fresh.token, first.token);
    assert.notEqual(fresh.refreshToken, first.refreshToken);
    await rotate(first.refreshToken, 401);
    await request('/auth/logout', { token: fresh.token, body: { refreshToken: fresh.refreshToken } });
    await me(first.token, 401);
    await me(fresh.token, 401);
    await rotate(fresh.refreshToken, 401);
    await me(other.token);
    await request('/auth/logout', { body: { refreshToken: other.refreshToken } });
    await me(other.token, 401);
});

test('expired access can log out with refresh, transient storage outages do not authorize a session', async () => {
    const s = await login();
    const expired = jwt.sign({ ...jwt.decode(s.token), exp: 1 }, process.env.JWT_SECRET);
    await me(expired, 401);
    offline = true;
    await me(s.token, 503);
    await request('/auth/logout', { token: s.token, status: 503 });
    offline = false;
    await request('/auth/logout', { token: expired, body: { refreshToken: s.refreshToken } });
    await rotate(s.refreshToken, 401);
});

test('reset is single-use, invalidates all prior logins and never echoes private fields', async () => {
    const a = await login(), b = await login();
    await request('/auth/forgot-password', { body: { email: credentials.email } });
    assert.ok(recovery);
    const bad = await request('/auth/reset-password', { body: { token: recovery, password: 'short' }, status: 400 });
    assert.ok(bad.errors.every(e => !('value' in e)));
    const body = { token: recovery, password: 'NewPassword2' };
    await request('/auth/reset-password', { body });
    await request('/auth/reset-password', { body, status: 400 });
    await me(a.token, 401);
    await rotate(b.refreshToken, 401);
    await request('/auth/login', { body: { ...credentials, password: body.password } });
});

test('changing the password requires the existing one and revokes sessions on other devices', async () => {
    const a = await login(), b = await login();
    const change = (currentPassword, status) => request('/users/password', { method: 'PUT', token: a.token,
        body: { currentPassword, newPassword: 'ChangedPassword5' }, status });
    await change('wrong', 400);
    await me(b.token);
    assert.equal((await change(credentials.password, 200)).signInRequired, true);
    await me(a.token, 401);
    await rotate(b.refreshToken, 401);
});
