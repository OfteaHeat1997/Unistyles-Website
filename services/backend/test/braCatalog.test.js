// Run from services/backend with node --test test/braCatalog.test.js
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');

const sku = (size, color, stockQuantity = 1) => ({
    sku: 'BRA-TEST', size, color, stockQuantity, inStock: true, price: '130.00', internalNote: 'private'
});
const photo = '00000000-0000-4000-8000-000000000001';
const products = [
    { id: 1, variants: [sku('36C', 'NEGRO'), sku('38B', 'BEIGE'), sku('36C', 'BEIGE', 0)] },
    { id: 8, ref: 'REF 011911 C', variants: [sku('36  C', 'BEIGE')], gallery: [{ id: photo, view: 'back' }] },
    { id: 20, variants: [sku('XL', 'DARK  RED'), sku('XXL', 'BEIGE')] },
    { id: 21, variants: [sku('36C', 'beige'), sku('368C', 'NEGRO')] },
    { id: 22, variants: [sku('36C', 'BEIGE')], in_stock: false },
    { id: 23, variants: [{ ...sku('36C', 'BEIGE'), inStock: false }] }
].map(p => ({ category_slug: 'bras', price: 130, ...p }));

// Exercise the real Express handlers with an isolated, read-only database stub.
const query = async (sql, params) => {
    assert.match(sql, /^\s*SELECT/);
    if (sql.includes('FROM product_variants')) {
        return { rows: Number(params[0]) === 50 ? [{ id: 123, product_id: 50, stock_quantity: 2 }] : [] };
    }
    if (sql.includes('WHERE p.id = $1')) return { rows: products.filter(p => p.id === Number(params[0])) };
    if (sql.includes('COUNT(*)')) return { rows: [{ total: products.length }] };
    assert.match(sql, /c.slug = \$1/);
    const [limit, offset] = params.slice(-2);
    return { rows: sql.includes('LIMIT') ? products.slice(offset, offset + limit) : products };
};
const deny = () => assert.fail('Unexpected admin middleware in a public GET test');
require.cache[require.resolve('../src/utils/db')] = { exports: { query } };
require.cache[require.resolve('../src/middleware/auth')] = { exports: { authenticate: deny, adminOnly: deny } };

const app = express();
app.use('/products', require('../src/routes/products'));
app.use('/variants', require('../src/routes/variants'));
let server;
before(async () => {
    await new Promise(resolve => { server = app.listen(0, '127.0.0.1', resolve); });
});
after(() => server.close());

async function get(path, status = 200) {
    const res = await fetch('http://127.0.0.1:' + server.address().port + path);
    assert.equal(res.status, status);
    return res.json();
}
const list = query => get('/products?category=bras&' + query);

test('size and color must match one available SKU before counting and paging', async () => {
    const data = await list('size=36+c&color=Beige&limit=1&page=2');
    assert.deepEqual(data.products.map(p => p.id), [21]);
    assert.deepEqual(data.pagination, { page: 2, limit: 1, total: 2, totalPages: 2 });
    assert.equal(data.products[0].variants.length, 1);
    assert.equal((await list('size=368C')).pagination.total, 0);
});

test('group, letter sizes, reference and normalized colors match exactly', async () => {
    assert.deepEqual((await list('reference=011911C&group=c')).products.map(p => p.id), [8]);
    assert.deepEqual((await list('group=letters&size=xl&color=dark+red')).products.map(p => p.id), [20]);
    assert.equal((await list('size=L')).pagination.total, 0);
    assert.equal((await list('group=B&size=36C')).pagination.total, 0);
    await get('/products?category=bras&size=' + 'X'.repeat(101), 400);
});

test('unfiltered and unrelated lists preserve ordinary pagination', async () => {
    assert.equal((await list('limit=2')).pagination.total, products.length);
    const other = await get('/products?category=cremas&size=XL&limit=1');
    assert.equal(other.products.length, 1);
    assert.equal('variants' in other.products[0], false);
});

test('detail and public variant fallback expose only the intended data', async () => {
    const item = await get('/products/8');
    assert.deepEqual(item.variants, [{
        sku: 'BRA-TEST', size: '36C', color: 'BEIGE', price: 130, stockQuantity: 1, inStock: true
    }]);
    assert.ok(item.gallery[0].endsWith('/assets/' + photo));
    const { variants } = await get('/variants/product/8');
    assert.deepEqual(variants, [{ ...item.variants[0], productId: 8, isActive: true }]);
    assert.equal((await get('/variants/product/50')).variants[0].id, 123);
});
