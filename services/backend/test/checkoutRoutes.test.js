// No external database, notification or payment provider is used.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const { once } = require('node:events');

const orderId = 'c4b95d1c-199a-4be2-9187-eed61dce70f8';
const checkoutId = '3bc58bc0-cb51-45a6-a0b0-6baae9b16c26';
const results = (...rows) => ({ rows, rowCount: rows.length });
let product, order, payment, sales, calls, notifications, providerStatus, created, recordedItem;

function mock(id, exports) {
    const filename = require.resolve(id);
    require.cache[filename] = { filename, id: filename, loaded: true, exports };
}

const query = async (text, args = []) => {
    const sql = text.trim().replace(/\s+/g, ' ');
    calls.push(sql);
    if (['BEGIN', 'ROLLBACK', 'COMMIT'].includes(sql) || sql.includes('pg_advisory_xact_lock')) return results();
    if (sql.includes('set_config')) return results();
    if (sql.includes('WHERE checkout_key=')) return order ? results(order) : results();
    if (sql.includes("key='free_delivery_threshold'")) return results({ value: 100 });
    if (sql.includes("key='dispatch_policy'")) return results({ value: { address: 'Test' }, address: 'Test' });
    if (sql.includes('FROM run_calendar')) return results({ id: 1, area: 'near', available: 2 });
    if (sql.includes('FROM delivery_runs')) return results();
    if (sql.includes('FROM delivery_zones')) return results({
        id: 1, slug: 'near', name: 'Test', fee: 5, free_enabled: true, neighborhoods: [],
        polygon: [[12.1, -69.1], [12.2, -69.1], [12.2, -68.9], [12.1, -68.9]]
    });
    if (sql.includes('FOR UPDATE OF p')) return results(structuredClone(product));
    if (sql.startsWith('INSERT INTO orders')) {
        sales++;
        order = {
            id: orderId, order_number: 'UNI-261226-0001', payment_method: args[4], subtotal: args[5], delivery_fee: args[6],
            discount: args[7], total: args[8], shipping_address: JSON.parse(args[9]), status: args[10], payment_status: args[11], currency: 'XCG', fulfilment: args[16], run_id: args[17]
        };
        return results(order);
    }
    if (sql.startsWith('INSERT INTO order_items')) {
        recordedItem = { productId: args[1], productSku: args[4], quantity: args[5], price: args[6], size: args[7], color: args[8] };
        return results();
    }
    if (sql.startsWith('UPDATE products')) {
        product.stock_quantity = args[0];
        product.variants = JSON.parse(args[2]);
        return results();
    }
    if (sql.startsWith('INSERT INTO payments')) {
        payment = { id: 'test', currency: 'XCG', method: args[1], amount: args[2], status: args[3], transaction_id: args[4] };
        return results();
    }
    if (sql.includes('FOR UPDATE OF o, p')) {
        return results({ ...order, transaction_id: payment.transaction_id, provider_response: payment.provider_response, payment_id: payment.id });
    }
    if (sql.includes('WHERE p.order_id=$1') && sql.includes("p.method='sentoo'")) {
        if (args[1] && args[1] !== payment.provider_response?.returnRef) return results();
        return results({ ...order, transaction_id: payment.transaction_id });
    }
    if (sql.startsWith("UPDATE payments SET method='sentoo'")) {
        payment.transaction_id = args[0];
        payment.provider_response = args[1];
        return results();
    }
    if (sql.startsWith("UPDATE orders SET payment_method='sentoo'")) return results();
    if (sql.startsWith('WITH changed AS')) {
        if (args[0] !== payment.transaction_id || payment.status !== 'pending') return results();
        order.payment_status = payment.status = args[1];
        if (args[1] === 'paid') order.status = 'confirmed';
        return results(order);
    }
    if (sql.startsWith('SELECT') && sql.includes('FROM orders')) return results(order);
    if (sql.startsWith('SELECT') && sql.includes('FROM payments')) return results(payment);
    throw new Error('Unexpected query: ' + sql);
};

mock('../src/utils/redis', { set: async () => 'OK' });
mock('../src/services/trackingNotice', { notify: async () => {} });
mock('../src/utils/db', { query, getClient: async () => ({ query, release() {} }) });
mock('../src/middleware/auth', { optionalAuth: (req, res, next) => next(), authenticate: (req, res) => res.sendStatus(401) });
mock('../src/utils/notifications', {
    sendOrderConfirmation: async () => { notifications++; },
    sendWhatsAppNotification: async () => {}, sendOrderStatusUpdate: async () => {}
});
mock('../src/services/sentoo', {
    isCheckoutReady: () => true, PAY_BASE: 'https://pay.sentoo.io',
    createTransaction: async () => { created++; return { transactionId: 'test', paymentUrl: 'https://pay.sentoo.io/p/test' }; },
    fetchStatus: async () => ({ status: providerStatus })
});

const app = express();
app.use(express.json());
app.use('/orders', require('../src/routes/orders'));
app.use('/payments', require('../src/routes/payments'));
app.use('/delivery', require('../src/routes/delivery'));

const body = {
    checkoutKey: checkoutId, fulfilment: 'delivery', runId: 1, expectedTotal: 104, items: [{ productId: 1, quantity: 1, size: '36B', color: 'BEIGE', price: 99 }],
    paymentMethod: 'bank_transfer', guestEmail: 'test@example.invalid',
    shippingAddress: { name: 'Test', phone: '+123456789', street: 'Test', area: 'Test A', city: 'Test A', landmark: 'Test', lat: 12.15, lng: -69 },
    expected: { subtotal: 99, deliveryFee: 5, discount: 0, total: 104 }
};

test('local HTTP order and payment flow', async t => {
    const server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    t.after(() => server.close());
    let cookie;
    const request = async (route, payload, headers = {}) => {
        const res = await fetch('http://127.0.0.1:' + server.address().port + route, {
            method: payload ? 'POST' : 'GET', headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}), ...headers },
            body: payload ? JSON.stringify(payload) : undefined
        });
        if (res.headers.get('set-cookie')) cookie = res.headers.get('set-cookie').split(';')[0];
        const text = await res.text();
        assert.ok(text.startsWith('{'), text.slice(0, 300));
        return { status: res.status, data: JSON.parse(text) };
    };
    function reset() {
        order = payment = cookie = null;
        sales = notifications = created = 0;
        calls = [];
        product = {
            id: 1, name: 'Test bra', category_slug: 'bras', price: 99, stock_quantity: 2, in_stock: true,
            variants: [{ sku: 'A', size: '36 B', color: 'BEIGE', inStock: true, stockQuantity: 2, price: 99 }]
        };
    }

    await t.test('guest checkout accepts only one email address for a private receipt', async () => {
        reset();
        const response = await request('/orders', { ...body, guestEmail: ['one@example.com', 'other@example.com'] });
        assert.equal(response.status, 400);
        assert.equal(sales, 0);
        assert.equal(notifications, 0);
    });

    await t.test('unknown variants and changed amounts roll back before insert', async () => {
        reset();
        assert.equal((await request('/delivery/zones')).data.zones[0].fee, 5);
        const invalid = await request('/orders', { ...body, items: [{ ...body.items[0], quantity: -1 }] });
        assert.equal(invalid.status, 400);
        const missing = await request('/orders', { ...body, items: [{ ...body.items[0], color: 'GRIS' }] });
        assert.equal(missing.status, 409);
        const stale = await request('/orders', { ...body, expected: { ...body.expected, total: 99 } });
        assert.equal(stale.status, 409);
        assert.equal(sales, 0);
        assert.equal(calls.filter(s => s === 'ROLLBACK').length, 2);
    });

    await t.test('pickup before calendar setup is explicit and delivery requires a landmark and GPS coverage', async () => {
        reset();
        const { runId, expected, ...pickup } = body;
        const quote = await request('/delivery/quote', {});
        assert.equal(quote.data.coordinatePickup, true);
        assert.equal((await request('/orders', { ...pickup, fulfilment: 'pickup', expectedTotal: 99 })).status, 400);
        assert.equal((await request('/orders', { ...body, paymentMethod: 'cod' })).status, 400);
        assert.equal((await request('/orders', { ...body, shippingAddress: { ...body.shippingAddress, lat: 12.25 } })).status, 422);
        const result = await request('/orders', { ...pickup, fulfilment: 'pickup', coordinatePickup: true, paymentMethod: 'cod', expectedTotal: 99 });
        assert.equal(result.status, 201);
        assert.equal(result.data.order.deliveryFee, 0);
        assert.equal(result.data.order.paymentStatus, 'pending_delivery');
    });

    await t.test('bank order retry does not duplicate stock deduction or notification', async () => {
        reset();
        const response = await request('/orders', body);
        assert.equal(response.status, 201);
        assert.equal(response.data.order.status, 'awaiting_payment');
        assert.equal(response.data.order.paymentStatus, 'pending');
        assert.equal(response.data.order.items[0].productSku, 'A');
        assert.equal((await request('/orders', body)).status, 409);
        assert.equal((await request('/orders', { ...body, notes: 'changed' })).status, 409);
        assert.deepEqual([sales, notifications, product.stock_quantity, product.variants[0].stockQuantity], [1, 1, 1, 1]);
    });

    await t.test('Sentoo verifies once and never reopens a paid order', async () => {
        reset();
        const response = await request('/orders', { ...body, paymentMethod: 'sentoo' });
        assert.equal(response.status, 201);
        assert.equal(notifications, 1);
        const route = '/payments/' + orderId + '/sentoo-status';
        assert.equal((await request(route)).data.paymentStatus, 'pending');
        assert.equal((await request(route, null, { cookie: '' })).status, 403);
        assert.equal((await request('/payments/sentoo', { orderId })).status, 200);
        assert.equal((await request('/payments/sentoo', { orderId })).status, 200);
        assert.equal(created, 1);
        providerStatus = 'success';
        assert.equal((await request(route)).data.paymentStatus, 'paid');
        const callback = await request(route, null, { cookie: '', 'X-Payment-Return': payment.provider_response.returnRef });
        assert.deepEqual(callback.data, { paymentStatus: 'paid' });
        assert.equal((await request('/payments/sentoo', { orderId })).status, 409);
        assert.equal(notifications, 1);
        assert.equal(sales, 1);
    });
});
