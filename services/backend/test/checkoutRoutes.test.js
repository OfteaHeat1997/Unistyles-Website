// No external database, notification or payment provider is used.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const { once } = require('node:events');

const orderId = 'c4b95d1c-199a-4be2-9187-eed61dce70f8';
const checkoutId = '3bc58bc0-cb51-45a6-a0b0-6baae9b16c26';
const results = (...rows) => ({ rows });
let product, order, payment, sales, calls, notifications, providerStatus, created, recordedItem;

function mock(id, exports) {
    const filename = require.resolve(id);
    require.cache[filename] = { filename, id: filename, loaded: true, exports };
}

const query = async (text, args = []) => {
    const sql = text.trim().replace(/\s+/g, ' ');
    calls.push(sql);
    if (['BEGIN', 'ROLLBACK', 'COMMIT'].includes(sql) || sql.includes('pg_advisory_xact_lock')) return results();
    if (sql.includes("shipping_address ->> 'checkoutId'")) return order ? results(order) : results();
    if (sql.includes('FOR UPDATE OF p')) return results(structuredClone(product));
    if (sql.includes('to_regclass')) return results({ zones: 'delivery_zones' });
    if (sql.includes('FROM delivery_zones')) return results({ id: 1, name: 'Test', fee: 5, free_threshold: 100, neighborhoods: [{ name: 'Test A' }] });
    if (sql.startsWith('INSERT INTO orders')) {
        sales++;
        order = {
            id: orderId, order_number: 'UNI-261226-0001', payment_method: args[4], subtotal: args[5], delivery_fee: args[6],
            discount: args[7], total: args[8], shipping_address: JSON.parse(args[9]), status: args[16], payment_status: args[17], currency: 'XCG'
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
    if (sql.startsWith('SELECT') && sql.includes('FROM order_items')) return results(recordedItem);
    if (sql.startsWith('SELECT') && sql.includes('FROM orders')) return results(order);
    if (sql.startsWith('SELECT') && sql.includes('FROM payments')) return results(payment);
    if (sql.startsWith('UPDATE payments SET transaction_id')) {
        payment.transaction_id = args[0];
        payment.provider_response = JSON.parse(args[1]);
        return results();
    }
    if (sql.startsWith('UPDATE payments SET status')) {
        payment.status = args[0];
        payment.provider_response = JSON.parse(args[1]);
        return results();
    }
    if (sql.startsWith('UPDATE orders SET status')) {
        order.status = args[0];
        order.payment_status = args[1];
        return results();
    }
    if (sql.startsWith('UPDATE orders SET payment_status')) return results();
    throw new Error('Unexpected query: ' + sql);
};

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
    checkoutId, items: [{ productId: 1, quantity: 1, size: '36B', color: 'BEIGE', price: 99 }],
    paymentMethod: 'bank_transfer', guestEmail: 'test@example.invalid',
    shippingAddress: { name: 'Test', phone: '+123456789', street: 'Test', area: 'Test A', city: 'Test A' },
    expected: { subtotal: 99, deliveryFee: 5, discount: 0, total: 104 }
};

test('local HTTP order and payment flow', async t => {
    const server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    t.after(() => server.close());
    const request = async (route, payload) => {
        const res = await fetch('http://127.0.0.1:' + server.address().port + route, payload ? {
            method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload)
        } : {});
        return { status: res.status, data: await res.json() };
    };
    function reset() {
        order = payment = null;
        sales = notifications = created = 0;
        calls = [];
        product = {
            id: 1, name: 'Test bra', category_slug: 'bras', price: 99, stock_quantity: 2, in_stock: true,
            variants: [{ sku: 'A', size: '36 B', color: 'BEIGE', inStock: true, stockQuantity: 2, price: 99 }]
        };
    }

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

    await t.test('bank order retry does not duplicate stock deduction or notification', async () => {
        reset();
        const response = await request('/orders', body);
        assert.equal(response.status, 201);
        assert.equal(response.data.order.status, 'awaiting_payment');
        assert.equal(response.data.order.paymentStatus, 'pending');
        assert.equal(response.data.order.items[0].productSku, 'A');
        assert.equal((await request('/orders', body)).status, 200);
        assert.equal((await request('/orders', { ...body, notes: 'changed' })).status, 409);
        assert.deepEqual([sales, notifications, product.stock_quantity, product.variants[0].stockQuantity], [1, 1, 1, 1]);
    });

    await t.test('Sentoo verifies once and never reopens a paid order', async () => {
        reset();
        const response = await request('/orders', { ...body, paymentMethod: 'sentoo' });
        assert.equal(response.status, 201);
        assert.equal(notifications, 0);
        const route = '/payments/' + orderId + '/sentoo-status';
        assert.equal((await request(route)).data.canRetry, true);
        assert.equal((await request('/payments/sentoo', { orderId })).status, 200);
        assert.equal((await request('/payments/sentoo', { orderId })).status, 200);
        assert.equal(created, 1);
        providerStatus = 'success';
        assert.equal((await request(route)).data.paymentStatus, 'paid');
        assert.equal((await request(route)).data.paymentStatus, 'paid');
        assert.equal((await request('/payments/sentoo', { orderId })).status, 409);
        assert.equal(notifications, 1);
        assert.equal(sales, 1);
    });
});
