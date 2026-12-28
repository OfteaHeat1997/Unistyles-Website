const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { createMailer } = require('../src/services/mail');

// No credentials, real transport, live database or external requests in these tests.
const env = {
    SMTP_HOST: 'smtp.example.com', SMTP_PORT: '587', SMTP_USER: 'test-user',
    SMTP_PASSWORD: 'test-fixture', EMAIL_FROM: 'Store <shop@example.com>',
    SITE_URL: 'https://store.example.com/', NODE_ENV: 'production'
};

test('missing configuration, sender injection and non-HTTPS production links fail closed before connecting', async () => {
    const invalid = Object.keys(env).filter(key => key !== 'NODE_ENV').map(key => ({ [key]: '' }));
    invalid.push({ SMTP_PORT: 'invalid' }, { SMTP_PORT: '70000' },
        { SITE_URL: 'http://example.com' }, { SITE_URL: 'https://example.com/path' },
        { EMAIL_FROM: 'shop@example.com\nBcc: other@example.com' },
        { EMAIL_FROM: 'shop@example.com,other@example.com' });
    for (const change of invalid) {
        let called = false;
        const service = createMailer({ env: { ...env, ...change }, transport() { called = true; } });
        assert.equal(await service.available(), false);
        assert.equal(service.failure(), 'configuration');
        assert.equal(called, false);
    }
});

test('verification uses authenticated TLS with limits on 465 and STARTTLS on 587; no message is sent', async () => {
    for (const port of [465, 587]) {
        let options, attempts = 0, sends = 0;
        const service = createMailer({
            env: { ...env, SMTP_PORT: String(port), SITE_URL: '', FRONTEND_URL: env.SITE_URL },
            transport(opts) {
                options = opts;
                return { verify: async () => { attempts++; return true; }, sendMail: async () => { sends++; } };
            }
        });
        assert.equal(service.publicOrigin(), 'https://store.example.com');
        assert.deepEqual(await Promise.all([service.available(), service.available()]), [true, true]);
        assert.equal(await service.available(), true);
        assert.equal(attempts, 1);
        assert.equal(sends, 0);
        assert.equal(options.secure, port === 465);
        assert.equal(options.requireTLS, port !== 465);
        assert.equal(options.tls.rejectUnauthorized, true);
        assert.equal(options.tls.minVersion, 'TLSv1.2');
        for (const key of ['dnsTimeout', 'connectionTimeout', 'greetingTimeout', 'socketTimeout']) {
            assert.ok(options[key] > 0 && options[key] <= 10000);
        }
    }
});

test('connection failures are cached, rechecked and never expose the provider response', async () => {
    let now = 0, checks = 0;
    const service = createMailer({
        env, now: () => now,
        transport: () => ({
            async verify() {
                checks++;
                if (checks === 1) throw Object.assign(new Error('private provider details'), { code: 'EAUTH' });
                return true;
            }
        })
    });
    assert.equal(await service.available(), false);
    assert.equal(service.failure(), 'authentication');
    assert.equal(await service.available(), false);
    assert.equal(checks, 1);
    now = 30000;
    assert.equal(await service.available(), true);
    assert.equal(checks, 2);
    now += 120000;
    assert.equal(await service.available(), true);
    assert.equal(checks, 3);
});

test('the common sender is mandatory, caller overrides are ignored and an empty acceptance list fails', async () => {
    let sent;
    const service = createMailer({
        env,
        transport: () => ({
            verify: async () => true,
            async sendMail(mail) { sent = mail; return { accepted: [] }; }
        })
    });
    await assert.rejects(() => service.send({ to: 'recipient@example.com', from: 'other@example.com' }), /not confirmed/);
    assert.deepEqual(sent.from, { name: 'Store', address: 'shop@example.com' });
});

test('private links cannot be addressed to multiple mailboxes or copied to another header', async () => {
    let attempts = 0;
    const service = createMailer({ env, transport() { attempts++; } });
    for (const to of [['one@example.com', 'two@example.com'], 'one@example.com,two@example.com',
        'one@example.com\r\nBcc: other@example.com', { address: 'one@example.com' }]) {
        await assert.rejects(() => service.send({ to }), /single recipient/);
    }
    assert.equal(attempts, 0);
});

test('CLI preflight rejects incomplete configuration without exposing values or making network requests', () => {
    const result = spawnSync(process.execPath, [require.resolve('../src/services/mail'), '--verify'], {
        env: { SMTP_USER: 'private-test-value' }, encoding: 'utf8'
    });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /configuration/);
    assert.doesNotMatch(result.stderr + result.stdout, /private-test-value/);
});

test('accounts, order receipts and tracking use the same sender and the correct registered address', async t => {
    const sent = [];
    const results = [];
    const service = createMailer({
        env, transport: () => ({
            verify: async () => true,
            async sendMail(message) { sent.push(message); return { accepted: [message.to] }; }
        })
    });
    function fixture(name, exports) {
        const path = require.resolve('../src/' + name);
        const saved = require.cache[path];
        require.cache[path] = { id: path, filename: path, loaded: true, exports };
        t.after(() => { if (saved) require.cache[path] = saved; else delete require.cache[path]; });
    }
    const previous = process.env.DELIVERY_MESSAGES;
    process.env.DELIVERY_MESSAGES = 'true';
    t.after(() => {
        if (previous == null) delete process.env.DELIVERY_MESSAGES;
        else process.env.DELIVERY_MESSAGES = previous;
    });
    fixture('services/mail', service);
    fixture('services/whatsapp', { isConfigured: () => true, sendTextMessage: async () => { throw Error('mock'); } });
    fixture('middleware/orderAccess', { privateLink: () => '/track-order?order=UNI-261226-0001' });
    fixture('utils/db', {
        async query(sql, values) {
            if (sql.includes('FROM users')) return { rows: [{ email: 'account@example.com' }] };
            if (sql.includes('FROM settings')) return { rows: [{ value: { auto: true } }] };
            if (sql.includes('INSERT INTO shipping_notices')) return { rowCount: 1 };
            if (sql.includes('UPDATE shipping_notices')) { results.push(values[3]); return {}; }
            throw new Error('Unexpected query');
        }
    });
    const notifications = require('../src/utils/notifications');
    const order = {
        user_id: 'fixture', guest_email: 'other@example.com', id: 'order', order_number: 'UNI-261226-0001',
        shipping_address: { name: 'Test', street: 'Test', city: 'Test', phone: 'test' },
        payment_method: 'bank_transfer', payment_status: 'pending', status: 'pending',
        subtotal: 10, delivery_fee: 5, discount: 0, total: 15
    };
    await notifications.sendVerificationEmail({ email: 'account@example.com' }, service.publicOrigin() + '/verify-email');
    await notifications.sendPasswordResetEmail({ email: 'account@example.com' }, service.publicOrigin() + '/reset-password');
    await notifications.sendOrderConfirmation(order, [{ productName: 'Test', price: 10, quantity: 1 }]);
    await require('../src/services/trackingNotice').notify(order, 'scheduled');
    assert.equal(sent.length, 4);
    assert.deepEqual(results, ['email']);
    assert.ok(sent.every(m => m.from.address === 'shop@example.com' && m.to === 'account@example.com'));
    assert.ok(sent.slice(2).every(m => m.text.includes('https://store.example.com/track-order?order=UNI-261226-0001')));
    const guest = { ...order, id: 'guest-order', user_id: null, guest_email: 'guest@example.com' };
    await notifications.sendOrderConfirmation(guest, [{ productName: 'Test', price: 10, quantity: 1 }]);
    await require('../src/services/trackingNotice').notify(guest, 'scheduled');
    assert.deepEqual(sent.slice(4).map(m => m.to), ['guest@example.com', 'guest@example.com']);
    assert.deepEqual(results, ['email', 'email']);
});
