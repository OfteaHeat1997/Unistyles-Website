const { test, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { cartProducts } = require('../src/services/cartProducts');
const original = global.fetch;
const row = { id: 3, category_id: { slug: 'bras' }, price: 130, in_stock: true, stock_quantity: 1, variants: [] };
process.env.DIRECTUS_URL = 'https://catalog.example.com';
afterEach(() => { global.fetch = original; });

test('cart reads only requested IDs from the public Directus catalog without credentials', async () => {
    global.fetch = async (url, init) => {
        assert.equal(url.origin, 'https://catalog.example.com');
        assert.equal(url.pathname, '/items/products');
        assert.equal(url.searchParams.get('filter[id][_in]'), '3,197');
        assert.equal(init.redirect, 'error');
        assert.deepEqual(Object.keys(init.headers), ['Accept', 'Cache-Control']);
        return Response.json({ data: [row] });
    };
    const products = await cartProducts([3, 197]);
    assert.deepEqual(products, [{ ...row, category_slug: 'bras' }]);
});

test('missing stock fields, another product or an HTML response cannot confirm availability', async () => {
    for (const response of [new Response('<html/>'), Response.json({ data: [{ ...row, variants: undefined }] }),
        Response.json({ data: [{ ...row, id: 197 }] }), Response.json({ data: [row, row] })]) {
        global.fetch = async () => response;
        await assert.rejects(cartProducts([3]), { statusCode: 503 });
    }
});
