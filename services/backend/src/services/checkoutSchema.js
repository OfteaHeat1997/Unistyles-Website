// Read metadata only. Never include SQL, customer rows or environment values in logs.
// The base contract predates the delivery bundle. Keep the two sets separate so
// a missing store table cannot be mistaken for a pending delivery migration.
const base = {
    users: 'id email password_hash first_name last_name phone is_verified is_admin created_at updated_at',
    addresses: 'id user_id',
    products: 'id ref name price in_stock stock_quantity image legacy_image',
    settings: 'key value',
    coupons: 'id code is_active times_used discount_type discount_value',
    orders: 'id order_number user_id guest_email guest_phone guest_name payment_method payment_status status subtotal delivery_fee discount total currency shipping_address delivery_date delivery_time_slot notes created_at updated_at',
    order_items: 'id order_id product_id variant_id product_name product_sku quantity price size color image_url',
    payments: 'id order_id method amount status transaction_id currency provider_response'
};
const delivery = {
    users: 'logistics_role',
    addresses: 'latitude longitude delivery_zone_id',
    orders: 'delivery_zone_id delivery_lat delivery_lng fulfilment run_id reserved_until coupon_id handoff_code checkout_key channel',
    order_items: 'brand unit_cost verified missing reserved_variant',
    delivery_zones: 'id slug name fee free_enabled free_threshold estimated_days color sort_order neighborhoods polygon is_active route_cutoff',
    delivery_runs: 'id area day capacity closed',
    service_holidays: 'day',
    weekly_routes: 'id area weekday',
    run_calendar: 'id area day capacity cutoff pickup_point departed_at closed',
    fulfilment_events: 'order_id status',
    logistics_audit: 'id',
    shipping_notices: 'order_id kind run_id'
};
const types = {
    'users.id': 'uuid', 'orders.id': 'uuid', 'orders.shipping_address': 'jsonb',
    'settings.value': 'jsonb', 'coupons.id': 'uuid', 'products.id': 'int4',
    'order_items.product_id': 'int4', 'order_items.order_id': 'uuid', 'payments.order_id': 'uuid'
};

function missing(contract, fields) {
    const issues = [];
    for (const [table, columns] of Object.entries(contract)) {
        const row = fields.get(table);
        if (!row) {
            issues.push(table);
            continue;
        }
        for (const name of columns.split(' ')) {
            const key = table + '.' + name;
            if (!row.has(name)) issues.push(key);
            else if (types[key] && types[key] !== row.get(name)) issues.push(key + ':type');
        }
    }
    return issues;
}

async function checkoutSchema(db) {
    const tables = Object.keys({ ...base, ...delivery });
    const { rows } = await db.query(`
        SELECT t.name AS relation, a.attname AS field, p.typname AS kind,
            EXISTS (SELECT 1 FROM pg_index i WHERE i.indrelid = a.attrelid
                AND i.indisunique AND i.indisvalid AND i.indimmediate AND i.indpred IS NULL
                AND i.indnkeyatts = 1 AND i.indkey[0] = a.attnum) AS unique_key,
            a.atthasdef AS has_default,
            EXISTS (SELECT 1 FROM pg_trigger tr WHERE tr.tgrelid = a.attrelid
                AND tr.tgname IN ('set_order_number','trg_orders_number')
                AND tr.tgenabled IN ('O','A')) AS numbered,
            to_regprocedure('expand_routes()') IS NOT NULL AS expansion
        FROM unnest($1::text[]) AS t(name)
        JOIN pg_attribute a ON a.attrelid = to_regclass(t.name)
        JOIN pg_type p ON p.oid = a.atttypid
        WHERE a.attnum > 0 AND NOT a.attisdropped`, [tables]);
    const fields = new Map();
    for (const { relation, field, kind } of rows) {
        if (!fields.has(relation)) fields.set(relation, new Map());
        fields.get(relation).set(field, kind);
    }
    const store = missing(base, fields);
    const logistics = missing(delivery, fields);
    for (const [table, field] of [['users','email'], ['settings','key'], ['orders','order_number']]) {
        const column = rows.find(r => r.relation === table && r.field === field);
        if (!column) continue;
        if (!column.unique_key) store.push(table + '.' + field + ':unique');
        if (field === 'order_number' && !column.has_default && !column.numbered) store.push('orders.order_number:generator');
    }
    if (!rows[0]?.expansion) logistics.push('expand_routes()');
    return { store, logistics };
}

module.exports = checkoutSchema;

if (require.main === module) {
    if (process.argv[2] !== '--check' || !process.env.DATABASE_URL) {
        console.error('Run node src/services/checkoutSchema.js --check inside the configured API.');
        process.exitCode = 2;
    } else {
        const { Client } = require('pg');
        const client = new Client({
            connectionString: process.env.DATABASE_URL,
            connectionTimeoutMillis: 5000,
            statement_timeout: 5000,
            ...(process.env.DATABASE_SSL === 'true' ? { ssl: { rejectUnauthorized: true } } : {})
        });
        (async () => {
            try {
                await client.connect();
                await client.query('BEGIN READ ONLY');
                const report = await checkoutSchema(client);
                await client.query('ROLLBACK');
                console.log(JSON.stringify(report));
                if (report.store.length || report.logistics.length) process.exitCode = 1;
            } catch {
                console.error('Could not inspect the store schema. No migration attempted.');
                process.exitCode = 2;
            } finally { await client.end(); }
        })().catch(() => { process.exitCode = 2; });
    }
}
