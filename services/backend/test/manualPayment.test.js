const { test } = require('node:test');
const assert = require('node:assert/strict');
const { settleDispatch } = require('../src/services/manualPayment');

const id = 'c4b95d1c-199a-4be2-9187-eed61dce70f8';
const adminId = 'c15c9428-19f5-4f34-978a-51c34691727c';
const args = (overrides = {}) => ({ id, adminId, body: {
    received: true, status: 'confirmed', reference: 'R-100', amount: '91.15', paymentMethod: 'bank_transfer', ...overrides
} });

function confirmManualPayment(db, data) {
    return settleDispatch(db, data, client => client.query('UPDATE orders SET status=$1', [data.body.status]));
}

// In-memory transaction double. No PostgreSQL server, Redis, SMTP or payment provider.
function database({ method = 'bank_transfer', status, paymentStatus, admin = true, duplicate = false, failOrder = false } = {}) {
    const order = {
        id, order_number: 'UNI-261226-0001', payment_method: method, total: '91.15', currency: 'XCG',
        status: status || (method === 'cod' ? 'shipped' : 'awaiting_payment'),
        fulfilment: method === 'cod' ? 'pickup' : 'delivery', handoff_code: '123456',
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
            if (sql === 'ROLLBACK' || sql.includes('set_config')) return rows();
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
    assert.equal(first.rows[0].payment_status, 'paid');
    assert.equal(first.rows[0].status, 'confirmed');
    const payment = db.state.payments[0];
    assert.equal(payment.status, 'paid');
    assert.equal(payment.transaction_id, db.state.order.order_number);
    assert.equal(payment.provider_response.manualConfirmation.amountCents, 9115);
    assert.equal(payment.provider_response.manualConfirmation.confirmedBy, adminId);
    assert.equal(JSON.stringify(first).includes('R-100'), false);
    await assert.rejects(confirmManualPayment(db, args({ reference: ' r-100 ', amount: 91.15 })), { statusCode: 409 });
    await assert.rejects(confirmManualPayment(db, args({ reference: 'OTHER' })), { statusCode: 409 });
    assert.equal(db.logs.filter(sql => sql.startsWith('UPDATE payments')).length, 1);
});

test('pickup cash requires a shipped pickup, exact code and a recipient in the same transition', async () => {
    const db = database({ method: 'cod' });
    const data = { paymentMethod: 'cod', status: 'delivered', code: '123456', recipient: 'Test' };
    for (const change of [{ recipient: '' }, { code: '123457' }, { status: 'confirmed' }, { received: false }]) {
        await assert.rejects(confirmManualPayment(db, args({ ...data, ...change })), { statusCode: 409 });
    }
    const response = await confirmManualPayment(db, args(data));
    assert.equal(response.rows[0].status, 'delivered');
    assert.equal(response.rows[0].payment_status, 'paid');
});

test('legacy dispatch client uses the locked amount and method without a separate receipt code', async () => {
    const db = database({ method: 'whatsapp', status: 'pending' });
    const result = await confirmManualPayment(db, { id, adminId, body: { status: 'confirmed', received: true } });
    assert.equal(result.rows[0].payment_status, 'paid');
    assert.equal(db.state.payments[0].provider_response.manualConfirmation.reference, null);
});

test('invalid manual receipt and changed amount never advance the shipment', async () => {
    const db = database();
    for (const change of [{ reference: '' }, { reference: '..' }, { reference: 'A'.repeat(101) }, { amount: 0 },
        { amount: -1 }, { amount: '91.151' }, { paymentMethod: 'sentoo' }, { paymentMethod: 'card' }, { status: 'paid' }]) {
        await assert.rejects(confirmManualPayment(db, args(change)));
    }
    assert.equal(db.logs.some(sql => sql.startsWith('UPDATE')), false);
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
