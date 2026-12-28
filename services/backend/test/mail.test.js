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
        assert.equal(options.forceAuth, true);
        assert.equal(options.tls.rejectUnauthorized, true);
        assert.equal(options.tls.minVersion, 'TLSv1.2');
        for (const key of ['dnsTimeout', 'connectionTimeout', 'greetingTimeout', 'socketTimeout']) {
            assert.ok(options[key] > 0 && options[key] <= 10000);
        }
    }
});

test('only configured channels select the sender and private messages have one envelope recipient', async () => {
    // Let Nodemailer compose the actual MIME message in memory, without SMTP or DNS.
    const composer = require('nodemailer').createTransport({
        streamTransport: true, buffer: true, disableFileAccess: true, disableUrlAccess: true
    });
    const messages = [];
    const service = createMailer({
        env: {
            ...env, EMAIL_FROM_ACCOUNTS: 'Accounts <accounts@example.com>',
            EMAIL_FROM_ORDERS: 'orders@example.com', EMAIL_FROM_DELIVERY: 'Delivery <delivery@example.com>'
        },
        transport: () => ({
            verify: async () => true,
            async sendMail(message) {
                const { envelope, message: mime } = await composer.sendMail(message);
                messages.push({ envelope, mime: mime.toString('utf8') });
                return { accepted: envelope.to };
            }
        })
    });
    const to = 'customer@example.com';
    const other = 'other@example.com';
    for (const channel of ['accounts', 'orders', 'delivery', undefined]) {
        await service.send({
            channel, to, subject: 'Test', text: 'Private link', html: '<p>Private link</p>',
            from: other, replyTo: other, cc: other, bcc: other, envelope: { from: other, to: other }
        });
    }
    assert.deepEqual(messages.map(m => m.envelope.from), [
        'accounts@example.com', 'orders@example.com', 'delivery@example.com', 'shop@example.com'
    ]);
    assert.match(messages[0].mime, /From: Accounts <accounts@example.com>/);
    for (const { envelope, mime } of messages) {
        assert.deepEqual(envelope.to, [to]);
        assert.doesNotMatch(mime, /other@example\.com/);
        assert.match(mime, /multipart\/alternative/);
    }
});

test('a missing channel override inherits the common sender even if another channel has an override', async () => {
    const sent = [];
    const service = createMailer({
        env: { ...env, EMAIL_FROM_ORDERS: 'orders@example.com' },
        transport: () => ({
            verify: async () => true,
            async sendMail(mail) { sent.push(mail.from.address); return { accepted: [mail.to] }; }
        })
    });
    for (const channel of ['orders', 'delivery', 'accounts']) {
        await service.send({ channel, to: 'recipient@example.com' });
    }
    assert.deepEqual(sent, ['orders@example.com', 'shop@example.com', 'shop@example.com']);
});

test('invalid overrides and unknown or inherited channel names fail before any connection', async () => {
    const to = 'recipient@example.com';
    let attempts = 0;
    const transport = () => { attempts++; };
    for (const key of ['EMAIL_FROM_ACCOUNTS', 'EMAIL_FROM_ORDERS', 'EMAIL_FROM_DELIVERY']) {
        for (const value of ['', ' ', 'missing-address', 'one@example.com,two@example.com',
            'Store <shop@example.com>\r\nBcc: other@example.com', 'Store <one@example.com> <two@example.com>']) {
            const service = createMailer({ env: { ...env, [key]: value }, transport });
            assert.equal(await service.available(), false);
            assert.equal(service.failure(), 'configuration');
            await assert.rejects(() => service.send({ to }), /unavailable/);
        }
    }
    const service = createMailer({ env, transport });
    for (const channel of ['constructor', '__proto__', 'toString', 'other', 'ACCOUNTS', '', null, ['orders']]) {
        await assert.rejects(() => service.send({ to, channel }), /channel/);
    }
    assert.equal(attempts, 0);
});

test('only Resend receives a stable per-message retry key without exposing account details', async () => {
    const attemptId = require('node:crypto').randomUUID();
    const mail = { to: 'example@example.com', channel: 'accounts', attemptId };
    for (const host of ['smtp.resend.com', 'smtp.example.com']) {
        const messages = [];
        const service = createMailer({
            env: {...env, SMTP_HOST:host}, transport: () => ({
                verify: async () => true,
                async sendMail(m) { messages.push(m); return {accepted:[m.to]}; }
            })
        });
        await service.send(mail);
        await service.send(mail);
        await service.send({...mail, attemptId:'bad\r\nBcc: extra@example.com'});
        const expected = host==='smtp.resend.com' ? {'Resend-Idempotency-Key':attemptId} : undefined;
        assert.deepEqual(messages.map(m=>m.headers),[expected,expected,undefined]);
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

test('accounts, receipts and tracking use the right senders and the correct registered address', async t => {
    const sent = [];
    const results = [];
    const service = createMailer({
        env: { ...env, EMAIL_FROM_ACCOUNTS: 'accounts@example.com', EMAIL_FROM_ORDERS: 'orders@example.com',
            EMAIL_FROM_DELIVERY: 'delivery@example.com' }, transport: () => ({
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
    assert.ok(sent.every(m => m.to === 'account@example.com'));
    assert.deepEqual(sent.map(m=>m.from.address),['accounts@example.com','accounts@example.com','orders@example.com','delivery@example.com']);
    assert.ok(sent.slice(2).every(m => m.text.includes('https://store.example.com/track-order?order=UNI-261226-0001')));
    const guest = { ...order, id: 'guest-order', user_id: null, guest_email: 'guest@example.com' };
    await notifications.sendOrderConfirmation(guest, [{ productName: 'Test', price: 10, quantity: 1 }]);
    await require('../src/services/trackingNotice').notify(guest, 'scheduled');
    assert.deepEqual(sent.slice(4).map(m => m.to), ['guest@example.com', 'guest@example.com']);
    assert.deepEqual(results, ['email', 'email']);
    const pickup = { ...guest, fulfilment:'pickup', currency:'XCG' };
    await notifications.sendOrderConfirmation(pickup, []);
    assert.match(sent.at(-1).html, /Wait for confirmation/);
    assert.doesNotMatch(sent.at(-1).text, /Delivery Address/);
    const tracking = require('../src/services/trackingNotice');
    await tracking.notify(pickup,'paid');
    await tracking.notify(pickup,'constructor');
    assert.equal(sent.length,7);
    await tracking.notify({...pickup,payment_status:'paid'},'paid');
    assert.equal(sent.at(-1).from.address,'orders@example.com');
    assert.match(sent.at(-1).text,/XCG 15\.00/);
    await tracking.notify(pickup,'processing');
    assert.match(sent.at(-1).text,/preparando/);
    await tracking.notify(pickup,'delivered');
    assert.match(sent.at(-1).text,/Recogiste/);
    assert.equal(sent.at(-1).from.address,'delivery@example.com');
});
