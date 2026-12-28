const db = require('../utils/db');

function validPoint([lat, lng]) {
    return Number.isFinite(lat) && Number.isFinite(lng) &&
        lat >= 12 && lat <= 12.45 && lng >= -69.25 && lng <= -68.7;
}

// Only advertise booked delivery for a usable boundary, not just a price row.
function usableBoundary(ring) {
    if (!Array.isArray(ring) || ring.length < 3 || ring.length > 100 ||
        !ring.every(p => Array.isArray(p) && p.length === 2 && validPoint(p))) return false;
    let area = 0;
    for (let i=0, j=ring.length-1; i<ring.length; j=i++) {
        area += ring[j][0]*ring[i][1] - ring[j][1]*ring[i][0];
    }
    return Math.abs(area) > 1e-10;
}

// A point on a border or in two overlapping zones needs manual review.
function contains(ring, lat, lng) {
    if (!usableBoundary(ring)) return false;
    let inside = false;
    for (let i=0, j=ring.length-1; i<ring.length; j=i++) {
        const [y, x] = ring[i], [a, b] = ring[j];
        const cross = (lng-x)*(a-y) - (lat-y)*(b-x);
        if (Math.abs(cross)<1e-10 && (lng-x)*(lng-b)<=0 && (lat-y)*(lat-a)<=0) return null;
        if ((y>lat)!==(a>lat) && lng < x+(lat-y)*(b-x)/(a-y)) inside = !inside;
    }
    return inside;
}

function matchingZone({lat, lng}, rows) {
    if (!validPoint([lat, lng])) return null;
    const matches = rows.map(z => contains(z.polygon,lat,lng));
    if (matches.includes(null) || matches.filter(Boolean).length!==1) return null;
    const {id, slug, name, fee, free_enabled} = rows[matches.indexOf(true)];
    return {id, slug, name, fee:Number(fee), free_enabled};
}

async function activeZones(client=db) {
    const { rows } = await client.query(`
        SELECT id, slug, name, fee, free_enabled, estimated_days, color, sort_order, neighborhoods, polygon
        FROM delivery_zones
        WHERE is_active AND (slug IN ('near','far','bandabou') OR slug LIKE 'custom-%')
        ORDER BY sort_order ASC, id ASC`);
    return rows;
}

async function zoneAt(point, client=db) {
    if (!validPoint([point.lat,point.lng])) return null;
    return matchingZone(point, await activeZones(client));
}

function bookableAreas(zones, windows) {
    const open = new Set(windows.filter(w => w.area !== 'pickup' && w.available > 0).map(w => w.area));
    return new Set(zones.filter(z => open.has(z.slug) && usableBoundary(z.polygon)).map(z => z.slug));
}

async function runs(admin=false,asOf=null) {
    if(admin) await db.query('SELECT expand_routes()');
    const {rows} = await db.query(`SELECT r.id,r.area,r.day::text,r.window_label,r.pickup_point,
        to_char(r.cutoff AT TIME ZONE 'America/Curacao','YYYY-MM-DD HH24:MI') AS cutoff,
        r.departed_at,r.closed,r.paused,r.holiday,r.route_id,r.recurring_active,r.capacity,
        r.capacity-(SELECT count(*)::int FROM orders WHERE run_id=r.id AND status!='cancelled') AS available
        FROM run_calendar r
        WHERE r.day >= (coalesce($2::timestamptz,now()) AT TIME ZONE 'America/Curacao')::date
          AND ($1 OR (NOT r.closed AND r.departed_at IS NULL AND r.cutoff>coalesce($2::timestamptz,now())))
        ORDER BY r.day,r.window_label,r.area`,[admin,asOf]);
    return admin ? rows : rows.filter(r=>r.available>0);
}

const { lockProducts, restoreLine, saveProducts } = require('../utils/orderInventory');

async function restoreStock(client, id) {
    const { rows } = await client.query('SELECT * FROM order_items WHERE order_id = $1 ORDER BY product_id', [id]);
    const products = await lockProducts(client, rows.map(item => item.product_id));
    for (const item of rows) restoreLine(products.get(item.product_id), item);
    await saveProducts(client, products);
}

// Releases unstarted or definitively failed attempts. An unverified bank charge
// must be reconciled with the provider before stock can go back on sale.
async function expireReservations() {
    const client = await db.getClient();
    try {
        await client.query('BEGIN');
        const {rows} = await client.query(`SELECT id FROM orders o WHERE reserved_until<=now()
            AND status IN ('pending','awaiting_payment') AND payment_status IN ('pending','failed')
            AND NOT EXISTS (SELECT 1 FROM payments WHERE order_id=o.id AND
                (status IN ('paid','refunded') OR (method='sentoo' AND transaction_id IS NOT NULL AND status='pending')))
            ORDER BY reserved_until LIMIT 50 FOR UPDATE SKIP LOCKED`);
        for (const {id} of rows) {
            await restoreStock(client,id);
            await client.query("UPDATE orders SET status='cancelled',payment_status='cancelled',exception='expired' WHERE id=$1",[id]);
            await client.query("UPDATE payments SET status='cancelled' WHERE order_id=$1",[id]);
        }
        await client.query('COMMIT');
    } catch (error) {
        await client.query('ROLLBACK');
        throw error;
    } finally { client.release(); }
}

module.exports = {usableBoundary, restoreStock, validPoint, zoneAt, runs, expireReservations, activeZones, matchingZone, bookableAreas};
