const { test } = require('node:test');
const assert = require('node:assert/strict');
const { confirmManualPayment } = require('../src/services/manualPayment');

const id = 'c4b95d1c-199a-4be2-9187-eed61dce70f8';
const adminId = 'c15c9428-19f5-4f34-978a-51c34691727c';
const args = (overrides = {}) => ({ id, adminId, body: {
    reference: 'R-100', amount: '91.15', paymentMethod: 'bank_transfer', ...overrides
} });

// In-memory transaction double. No PostgreSQL server, Redis, SMTP or payment provider.
function database({ method = 'bank_transfer', status, paymentStatus, admin = true, duplicate = false, failOrder = false } = {}) {
    const order = {
        id, order_number: 'UNI-261226-0001', payment_method: method, total: '91.15', currency: 'XCG',
        status: status || (method === 'cod' ? 'confirmed' : 'awaiting_payment'),
        payment_status: paymentStatus || (method === 'cod' ? 'pending_delivery' : 'pending')
    };
    const payment = {
        id: 'P1', method, currency: 'XCG', status: order.payment_status, amount: '91.15',
        transaction_id: method === 'bank_transfer' ? order.order_number : null, provider_response: null
    };
    const state = { order, payments: [payment] };
    const logs = [];
    let snapshot;
    const rows = (...values) => ({ rows: structuredClone(values) });
    return { state, logs, getClient: async () => ({
        async query(query, params = []) {
            const sql = query.trim().replace(/\s+/g, ' ');
            logs.push(sql);
            if (sql === 'BEGIN') { snapshot = structuredClone(state); return rows(); }
            if (sql === 'COMMIT') { Object.assign(state, snapshot); return rows(); }
            if (sql === 'ROLLBACK') return rows();
            if (sql.includes('FROM users')) {
                assert.match(sql, /is_admin IS TRUE FOR SHARE/);
                assert.equal(params[0], adminId);
                return admin ? rows({ id: adminId }) : rows();
            }
            if (sql.includes('FROM orders')) {
                assert.match(sql, /FOR UPDATE/);
                return snapshot.order ? rows(snapshot.order) : rows();
            }
            if (sql.includes('FROM payments p')) {
                assert.match(sql, /FOR UPDATE/);
                return rows(...snapshot.payments);
            }
            if (sql.includes('pg_advisory_xact_lock')) {
                assert.equal(params[0], 'R-100');
                return rows();
            }
            if (sql.startsWith('SELECT 1 FROM payments')) {
                assert.ok(logs.at(-2).includes('pg_advisory_xact_lock'));
                assert.equal(params[1], 'R-100');
                return duplicate ? rows({}) : rows();
            }
            if (sql.startsWith('UPDATE payments')) {
                snapshot.payments[0].status = 'paid';
                snapshot.payments[0].provider_response = JSON.parse(params[0]);
                return rows({ id: 'P1' });
            }
            if (sql.startsWith('UPDATE orders')) {
                if (failOrder) return rows();
                snapshot.order.payment_status = 'paid';
                snapshot.order.status = params[0];
                return rows({ status: params[0], payment_status: 'paid' });
            }
            throw new Error('Unexpected SQL: ' + sql);
        },
        release() { logs.push('RELEASE'); }
    }) };
}

test('manual transfer records one receipt, preserves the bank reference and is idempotent', async () => {
    const db = database();
    const first = await confirmManualPayment(db, args());
    assert.equal(first.alreadyConfirmed, false);
    assert.equal(first.order.payment_status, 'paid');
    assert.equal(first.order.status, 'confirmed');
    const payment = db.state.payments[0];
    assert.equal(payment.status, 'paid');
    assert.equal(payment.transaction_id, db.state.order.order_number);
    assert.equal(payment.provider_response.manualConfirmation.amountCents, 9115);
    assert.equal(payment.provider_response.manualConfirmation.confirmedBy, adminId);
    assert.equal(JSON.stringify(first).includes('R-100'), false);
    const replay = await confirmManualPayment(db, args({ reference: ' r-100 ', amount: 91.15 }));
    assert.equal(replay.alreadyConfirmed, true);
    await assert.rejects(confirmManualPayment(db, args({ reference: 'OTHER' })), { statusCode: 409 });
    assert.equal(db.logs.filter(sql => sql.startsWith('UPDATE payments')).length, 1);
});

test('cash collection preserves shipment progress and WhatsApp advances only on payment', async () => {
    for (const [method, status, expected] of [
        ['cod', 'pending', 'confirmed'], ['cod', 'processing', 'processing'],
        ['cod', 'shipped', 'shipped'], ['cod', 'delivered', 'delivered'],
        ['whatsapp', 'pending', 'confirmed']
    ]) {
        const db = database({ method, status });
        const response = await confirmManualPayment(db, args({ paymentMethod: method }));
        assert.equal(response.order.status, expected);
        assert.equal(response.order.payment_status, 'paid');
    }
});

test('invalid request, card, Sentoo, negative, missing and sub-cent amounts are rejected before writes', async () => {
    const db = database();
    for (const change of [{ reference: '' }, { reference: '..' }, { reference: 'A'.repeat(101) }, { amount: 0 },
        { amount: -1 }, { amount: null }, { amount: '91.151' }, { currency: 'USD' }, { paymentMethod: 'sentoo' },
        { paymentMethod: 'card' }, { status: 'paid' }]) {
        await assert.rejects(confirmManualPayment(db, args(change)), { statusCode: 400 });
    }
    assert.equal(db.logs.length, 0);
});

test('recheck admin inside transaction, reject duplicate reference and roll back partial write', async () => {
    for (const config of [{ admin: false }, { duplicate: true }, { failOrder: true }]) {
        const db = database(config);
        await assert.rejects(confirmManualPayment(db, args()), { statusCode: config.admin === false ? 403 : 409 });
        assert.equal(db.state.payments[0].status, 'pending');
        assert.equal(db.state.order.payment_status, 'pending');
        assert.deepEqual(db.logs.slice(-2), ['ROLLBACK', 'RELEASE']);
    }
});

test('never alter closed, mismatched, provider-managed or multiple payments', async () => {
    const changes = [
        state => { state.order.status = 'cancelled'; },
        state => { state.order.payment_status = 'refunded'; },
        state => { state.order.payment_status = 'paid'; },
        state => { state.order.payment_method = 'sentoo'; },
        state => { state.order.total = '92.15'; },
        state => { state.order.currency = 'USD'; },
        state => { state.payments[0].currency = 'USD'; },
        state => { state.payments[0].amount = '91.14'; },
        state => { state.payments[0].status = 'paid'; },
        state => { state.payments[0].method = 'sentoo'; },
        state => { state.payments[0].provider = 'sentoo'; },
        state => { state.payments[0].transaction_id = 'external'; },
        state => { state.payments[0].provider_response = { status: 'success' }; },
        state => { state.payments.length = 0; },
        state => { state.payments.push({ method: 'sentoo' }); }
    ];
    for (const mutate of changes) {
        const db = database();
        mutate(db.state);
        await assert.rejects(confirmManualPayment(db, args()), { statusCode: 409 });
        assert.equal(db.logs.some(sql => sql.startsWith('UPDATE')), false);
    }
});

test('admin HTTP route requires both authentication and the administrator permission', async t => {
    const express = require('express');
    const { once } = require('node:events');
    const db = database();
    function stub(moduleName, exports) {
        const path = require.resolve(moduleName);
        const prior = require.cache[path];
        require.cache[path] = { filename: path, id: path, loaded: true, exports };
        t.after(() => { if (prior) require.cache[path] = prior; else delete require.cache[path]; });
    }
    stub('../src/utils/db', db);
    stub('../src/utils/notifications', { sendOrderStatusUpdate: async () => {} });
    stub('../src/middleware/auth', {
        authenticate(req, res, next) {
            if (!req.headers.authorization) return res.sendStatus(401);
            req.user = { id: adminId };
            next();
        },
        adminOnly(req, res, next) {
            if (req.headers.authorization !== 'admin') return res.sendStatus(403);
            next();
        }
    });
    const app = express();
    app.use(express.json());
    app.use('/api/admin', require('../src/routes/admin'));
    const server = app.listen(0, '127.0.0.1');
    t.after(() => server.close());
    await once(server, 'listening');
    const url = 'http://127.0.0.1:' + server.address().port + '/api/admin/orders/' + id + '/confirm-payment';
    const submit = authorization => fetch(url, {
        method: 'POST', headers: { 'Content-Type': 'application/json', authorization }, body: JSON.stringify(args().body)
    });
    assert.equal((await submit('')).status, 401);
    assert.equal((await submit('customer')).status, 403);
    assert.equal(db.logs.length, 0);
    const accepted = await submit('admin');
    assert.equal(accepted.status, 200);
    assert.equal((await accepted.json()).order.payment_status, 'paid');
    assert.equal((await (await submit('admin')).json()).alreadyConfirmed, true);
});
