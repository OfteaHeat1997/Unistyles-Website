const { test } = require('node:test');
const assert = require('node:assert/strict');
const { resolveOrderLine, reserveLine, restoreLine, cents } = require('../src/utils/orderInventory');
const { checkoutTotals, discountCents } = require('../src/utils/orderTotals');
const { getFreeShippingThreshold, deliveryCost } = require('../src/services/delivery');
const { paymentLink, providerTransition } = require('../src/services/paymentState');

function model() {
    return {
        id: 1, ref: 'REF 011473', category_slug: 'bras', price: '110.00', name: 'Bra',
        in_stock: true, stock_quantity: 3,
        variants: [
            { sku: 'A', size: '36 B', color: 'BEIGE', stockQuantity: 2, price: '99.75', inStock: true, extra: 'preserve' },
            { sku: 'B', size: '36 B', color: 'VERDE', stockQuantity: 0, inStock: false },
            { sku: 'C', size: '36 B', color: 'GRIS', stockQuantity: 0, inStock: false },
            { sku: 'D', size: '38B', color: 'NEGRO', stockQuantity: 1, inStock: true }
        ]
    };
}
const item = { size: '36B', color: ' beige ', quantity: 1 };

test('model availability never overrides absent, disabled, mismatched or empty SKUs', () => {
    const product = model();
    for (const color of ['VERDE', 'gris', 'NEGRO', '', undefined]) {
        assert.throws(() => resolveOrderLine(product, { ...item, color }), { statusCode: 409 });
    }
    product.variants[0].inStock = false;
    assert.throws(() => resolveOrderLine(product, item));
    product.variants = [];
    assert.throws(() => resolveOrderLine(product, item));
});

test('reservation reduces exact SKU, accumulates repeated lines and restores only that SKU', () => {
    const product = model();
    const line = reserveLine(product, item);
    assert.deepEqual([line.price, line.productSku, line.size, line.color], [99.75, 'A', '36B', 'BEIGE']);
    reserveLine(product, item);
    assert.equal(product.stock_quantity, 1);
    assert.equal(product.variants[0].inStock, false);
    assert.equal(product.variants[0].extra, 'preserve');
    assert.throws(() => reserveLine(product, item));
    reserveLine(product, { quantity: 1, size: '38 B', color: 'NEGRO' });
    assert.equal(product.in_stock, false);
    restoreLine(product, { ...item, product_sku: 'A' });
    assert.deepEqual(product.variants.map(v => v.stockQuantity), [1, 0, 0, 0]);
    assert.equal(product.stock_quantity, 1);
    assert.equal(product.in_stock, true);
    assert.throws(() => restoreLine(product, { ...item, product_sku: 'Z' }));
});

test('reject invalid quantities, ambiguous combinations and excessive price precision', () => {
    for (const quantity of [-1, 0, null, 0.1, '1', Infinity]) {
        assert.throws(() => reserveLine(model(), { ...item, quantity }), { statusCode: 400 });
    }
    const p = model();
    p.variants.push({ ...p.variants[0], sku: 'DD' });
    assert.throws(() => resolveOrderLine(p, item));
    for (const value of ['3.021', null, '', '2xyz', -4]) assert.throws(() => cents(value));
});

test('a simple item with zero units cannot be sold even when marked available', () => {
    const p = { id: 2, price: '13.99', stock_quantity: 0, in_stock: true, variants: null };
    assert.throws(() => reserveLine(p, { quantity: 1 }));
    p.stock_quantity = 2;
    reserveLine(p, { quantity: 2 });
    assert.equal(p.stock_quantity, 0);
    assert.equal(p.in_stock, false);
});

test('GPS delivery needs coverage and an enabled threshold after discounts', async () => {
    const zone = { id: 1, name: 'Test', fee: '7.25', free_enabled: true };
    assert.equal(deliveryCost(zone, 19.99, 20).fee, 7.25);
    assert.equal(deliveryCost(zone, 20, 20).fee, 0);
    assert.equal(deliveryCost({ ...zone, free_enabled: false }, 100, 20).fee, 7.25);
    assert.equal(deliveryCost(null, 100, 20).fee, null);
    assert.throws(() => deliveryCost({ ...zone, fee: null }, 100, 20), { statusCode: 503 });
    await assert.rejects(getFreeShippingThreshold({ query: async () => ({ rows: [] }) }), { statusCode: 503 });
});

test('legacy catalog without SKU can restore only a reserved size once', () => {
    const product = { id: 1, name: 'Test', ref: 'P1', price: 99, stock_quantity: 3, in_stock: true,
        variants: [{ size: 'M', color: 'Red', stockQuantity: 1, inStock: true }] };
    const item = { size: 'M', color: 'red', quantity: 1 };
    const line = reserveLine(product, item);
    assert.equal(line.productSku, 'P1');
    assert.equal(product.variants[0].stockQuantity, 0);
    restoreLine(product, { ...item, product_sku: 'P1', reserved_variant: true });
    assert.equal(product.variants[0].stockQuantity, 1);
    restoreLine(product, { ...item, product_sku: 'P1', reserved_variant: false });
    assert.equal(product.variants[0].stockQuantity, 1);
});

test('coupon validation and expected amounts are calculated in cents', () => {
    const coupon = { is_active: true, discount_type: 'percentage', discount_value: '10', times_used: 1 };
    const discount = discountCents(coupon, 1005);
    assert.equal(discount, 101);
    assert.equal(discountCents({ ...coupon, max_discount: '0.50' }, 1005), 50);
    assert.throws(() => discountCents({ ...coupon, max_uses: 1 }, 1005));
    assert.throws(() => discountCents({ ...coupon, valid_until: '2021-01-01' }, 1005));
    assert.throws(() => discountCents(null, 1005));
    const lines = [{ price: 3.35, quantity: 3 }];
    const expected = { subtotal: 10.05, discount: 1.01, deliveryFee: 4.5, total: 13.54 };
    assert.deepEqual(checkoutTotals(lines, 4.5, discount, expected), expected);
    assert.throws(() => checkoutTotals(lines, 5, discount, expected), { statusCode: 409 });
});

test('only trusted provider links are returned and terminal states are explicit', () => {
    const base = 'https://pay.sentoo.io';
    assert.equal(paymentLink(base, 'p1', 'https://other.invalid'), base + '/p/p1');
    assert.equal(paymentLink(base, 'p1', base + '/pay/order'), base + '/pay/order');
    assert.equal(providerTransition('failed'), null);
    assert.equal(providerTransition('expired'), 'failed');
    assert.equal(providerTransition('success'), 'paid');
});

test('unverified sizes and free-looking catalog entries cannot reach checkout', () => {
    const row = { id: 9, category_slug: 'shapewear', in_stock: true, stock_quantity: 1, price: '70.00' };
    const choice = { quantity: 1, size: 'M', color: 'Beige' };
    assert.throws(() => resolveOrderLine(row, choice));
    const garment = { ...row, size: 'S, M', color: 'Beige' };
    assert.equal(resolveOrderLine(garment, choice).price, 70);
    assert.throws(() => resolveOrderLine(garment, { ...choice, size: 'XL' }));
    assert.throws(() => resolveOrderLine(garment, { ...choice, color: 'Black' }));
    assert.throws(() => resolveOrderLine({ ...garment, price: 0 }, choice));
});
