const { cents } = require('../utils/orderInventory');

const unavailable = () => Object.assign(new Error('Delivery rates are unavailable. Please retry or contact the store.'), { statusCode: 503 });
const areaKey = value => String(value || '').trim().toLowerCase();

function deliveryCatalog(rows, globalThreshold) {
    const seen = new Set();
    try {
        const freeShippingThreshold = globalThreshold == null ? null : cents(globalThreshold) / 100;
        const zones = rows.map(row => {
            const names = typeof row.neighborhoods === 'string' ? JSON.parse(row.neighborhoods) : row.neighborhoods;
            if (!Array.isArray(names)) throw unavailable();
            const neighborhoods = names.map(value => {
                const name = (typeof value === 'string' ? value : value?.name)?.trim();
                const key = areaKey(name);
                if (!key || seen.has(key)) throw unavailable();
                seen.add(key);
                return { name, desc: typeof value?.desc === 'string' ? value.desc : '' };
            });
            return {
                id: row.id, name: row.name, slug: row.slug, color: row.color, estimatedDays: row.estimated_days,
                sortOrder: row.sort_order, neighborhoods, fee: cents(row.fee) / 100,
                freeThreshold: row.free_threshold == null ? freeShippingThreshold : cents(row.free_threshold) / 100
            };
        }).filter(zone => zone.neighborhoods.length > 0);
        if (!zones.length) throw unavailable();
        return { zones, freeShippingThreshold };
    } catch {
        throw unavailable();
    }
}

async function loadDeliveryCatalog(client) {
    try {
        const { rows: [schema] } = await client.query(
            "SELECT to_regclass('delivery_zones') AS zones, to_regclass('settings') AS settings"
        );
        if (!schema.zones) {
            console.error('Delivery unavailable: delivery_zones is missing. Check database/migrations/002_delivery_zones.sql.');
            throw unavailable();
        }
        const { rows } = await client.query(
            "SELECT z.* FROM delivery_zones z WHERE z.is_active = TRUE ORDER BY (to_jsonb(z)->>'sort_order')::int, z.id"
        );
        // Some installations have a CMS settings table without commerce columns.
        const settings = schema.settings
            ? await client.query("SELECT to_jsonb(s)->>'value' AS value FROM settings s WHERE to_jsonb(s)->>'key' = 'free_delivery_threshold'")
            : null;
        return deliveryCatalog(rows, settings?.rows[0]?.value);
    } catch (error) {
        console.error('Delivery configuration unavailable. Check active zones, rates and unique neighborhoods.', error.code || '');
        throw unavailable();
    }
}

function deliveryQuote(catalog, area, subtotal) {
    const zone = catalog.zones.find(z => z.neighborhoods.some(n => areaKey(n.name) === areaKey(area)));
    if (!zone) throw Object.assign(new Error('Select a covered delivery area.'), { statusCode: 404 });
    const qualifiesForFreeShipping = zone.fee === 0 || (zone.freeThreshold != null && cents(subtotal) >= cents(zone.freeThreshold));
    const { id, slug, name, color, estimatedDays } = zone;
    return {
        area, zone: { id, slug, name, color, estimatedDays }, baseFee: zone.fee,
        fee: qualifiesForFreeShipping ? 0 : zone.fee, freeShippingThreshold: zone.freeThreshold, qualifiesForFreeShipping
    };
}

module.exports = { deliveryCatalog, loadDeliveryCatalog, deliveryQuote };
