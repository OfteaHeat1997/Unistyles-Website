const { test } = require('node:test');
const assert = require('node:assert/strict');
const checkoutSchema = require('../src/services/checkoutSchema');

test('checkout readiness uses a single catalog SELECT and separates missing base and delivery objects', async () => {
    let queries = 0;
    const report = await checkoutSchema({ query: async (sql, params) => {
        queries++;
        assert.match(sql, /^\s*SELECT/);
        assert.doesNotMatch(sql, /\b(?:insert|update|delete|alter|create|drop|truncate|grant|execute)\b/i);
        assert.match(sql, /pg_attribute/);
        assert.ok(params[0].includes('run_calendar'));
        return { rows: [] };
    } });
    assert.equal(queries, 1);
    assert.ok(report.store.includes('orders') && !report.store.includes('delivery_zones'));
    assert.ok(report.logistics.includes('delivery_zones') && report.logistics.includes('expand_routes()'));
});

test('schema diagnostics identify incompatible fields without logging arbitrary names or data', async () => {
    const report = await checkoutSchema({ query: async () => ({ rows: [
        { relation: 'orders', field: 'id', kind: 'int4', expansion: true },
        { relation: 'orders', field: 'order_number', unique_key: true, numbered: false },
        { relation: 'users', field: 'email', unique_key: false },
        { relation: 'users', field: 'unrelated_private_field', kind: 'private_type' }
    ] }) });
    assert.ok(report.store.includes('orders.id:type'));
    assert.ok(report.store.includes('orders.order_number:generator'));
    assert.ok(report.store.includes('users.email:unique'));
    assert.ok(report.logistics.includes('orders.run_id'));
    assert.ok(!report.logistics.includes('expand_routes()'));
    assert.doesNotMatch(JSON.stringify(report), /private/);
});
