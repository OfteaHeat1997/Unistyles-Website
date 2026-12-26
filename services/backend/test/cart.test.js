const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const express = require('express');
const { once } = require('node:events');

delete process.env.DIRECTUS_URL;
const products = [
    { id: 1, category_slug: 'bras', price: 110, name: 'Bra', in_stock: true, stock_quantity: 3,
        variants: [
            { sku: 'A', size: '38B', color: 'BEIGE', price: 110, stockQuantity: 2, inStock: true },
            { sku: 'B', size: '38B', color: 'BLANCO', price: 110, stockQuantity: 1, inStock: true },
            { sku: 'C', size: '36B', color: 'VERDE', price: 110, stockQuantity: 0, inStock: false }
        ], image: 'beige', gallery: [{ view: 'front', color: 'BEIGE', id: 'beige' }, { view: 'front', color: 'BLANCO', id: 'white' }] },
    { id: 2, category_slug: 'colonias', price: '60.25', name: 'Perfume', in_stock: true, stock_quantity: 1 },
    { id: 3, category_slug: 'accessories', price: 20, name: 'Empty', in_stock: true, stock_quantity: 0 }
];
const cache = new Map(), accounts = new Map();
function mock(name, exports) {
    const filename = require.resolve('../src/' + name);
    require.cache[filename] = { id: filename, filename, loaded: true, exports };
}
async function query(sql, params) {
    if (sql.includes('FROM products p')) return { rows: products.filter(p => params[0].includes(p.id)) };
    if (sql.startsWith('SELECT items FROM carts')) return { rows: [{ items: JSON.parse(accounts.get(params[0]) || '[]') }] };
    if (sql.startsWith('UPDATE carts SET')) accounts.set(params[1], params[0]);
    else if (!/^(BEGIN|COMMIT|ROLLBACK|INSERT INTO carts)/.test(sql)) throw new Error('Unexpected SQL');
    return { rows: [] };
}
mock('utils/db', { query, getClient: async () => ({ query, release() {} }) });
mock('utils/redis', {
    get: async k => cache.get(k),
    set: async (k, v) => { if (!cache.has(k)) cache.set(k, v); },
    eval: async (_, count, key, old, next) => {
        if ((cache.get(key) || '') !== old) return 0;
        if (next === '[]') cache.delete(key);
        else cache.set(key, next);
        return 1;
    }
});
mock('middleware/auth', { authenticate(req, res, next) { req.user = { id: 42 }; next(); } });
const app = express().use(express.json()).use('/api/cart', require('../src/routes/cart'));
const server = app.listen(0, '127.0.0.1');
const ready = once(server, 'listening');
after(() => server.close());
function shopper(id = randomUUID(), account = false) {
    return async (method, path = '', body, status = 200) => {
        await ready;
        const headers = { 'content-type': 'application/json', 'x-cart-id': id };
        if (account) headers.authorization = 'test-session';
        const response = await fetch('http://127.0.0.1:' + server.address().port + '/api/cart' + path,
            { headers, method, body: body && JSON.stringify(body) });
        const json = await response.json();
        assert.equal(response.status, status, JSON.stringify(json));
        return json;
    };
}
const beige = { productId: 1, quantity: 1, size: '38B', color: 'BEIGE' };
const white = { ...beige, color: 'BLANCO' };

test('same model and size keep independent colors, covers and quantities after reload', async () => {
    const request = shopper();
    await request('POST', '/add', beige);
    const two = await request('POST', '/add', white);
    assert.deepEqual(two.items.map(i => i.sku), ['A', 'B']);
    assert.match(two.items[1].image, /assets\/white$/);
    await request('PUT', '/update', { ...beige, quantity: 2 });
    assert.equal((await request('GET')).subtotal, 330);
    await request('DELETE', '/remove/1', null, 404);
    const left = await request('DELETE', '/remove/1?size=38B&color=BLANCO');
    assert.deepEqual(left.items.map(i => [i.color, i.quantity]), [['BEIGE', 2]]);
    assert.equal((await request('DELETE', '/clear')).itemCount, 0);
});

test('rejects sold colors, counts of zero, partial selections and merged overages without changing cart', async () => {
    const request = shopper();
    await request('POST', '/add', { ...beige, size: '36B', color: 'VERDE' }, 409);
    await request('POST', '/add', { productId: 3 }, 409);
    await request('POST', '/add', { productId: 1 }, 409);
    await request('POST', '/add', { ...beige, quantity: 0 }, 400);
    await request('POST', '/add', white);
    await request('POST', '/add', white, 409);
    assert.equal((await request('GET')).itemCount, 1);
});

test('simple product uses the server price and remains removable after selling out', async () => {
    const request = shopper();
    const result = await request('POST', '/add', { productId: 2, price: 0 });
    assert.equal(result.subtotal, 60.25);
    products[1].stock_quantity = 0;
    try {
        assert.equal((await request('GET')).items[0].inStock, false);
        assert.equal((await request('DELETE', '/remove/2')).itemCount, 0);
    } finally { products[1].stock_quantity = 1; }
});

test('merges a guest cart exactly once, restores a conflicting guest cart and isolates accounts', async () => {
    const id = randomUUID(), guest = shopper(id), user = shopper(id, true);
    await guest('POST', '/add', white);
    assert.equal((await user('POST', '/merge', { guestCartId: id })).itemCount, 1);
    assert.equal((await guest('GET')).itemCount, 0);
    assert.equal((await user('POST', '/merge', { guestCartId: id })).itemCount, 1);
    await guest('POST', '/add', white);
    await user('POST', '/merge', { guestCartId: id }, 409);
    assert.equal((await guest('GET')).itemCount, 1);
    assert.equal((await user('GET')).itemCount, 1);
});
