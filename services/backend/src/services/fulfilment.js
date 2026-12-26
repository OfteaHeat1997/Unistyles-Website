const db = require('../utils/db');

function validPoint([lat, lng]) {
    return Number.isFinite(lat) && Number.isFinite(lng) &&
        lat >= 12 && lat <= 12.45 && lng >= -69.25 && lng <= -68.7;
}

// A point on a border or in two overlapping zones needs manual review.
function contains(ring, lat, lng) {
    if (!Array.isArray(ring) || ring.length < 3) return false;
    let inside = false;
    for (let i=0, j=ring.length-1; i<ring.length; j=i++) {
        const [y, x] = ring[i], [a, b] = ring[j];
        const cross = (lng-x)*(a-y) - (lat-y)*(b-x);
        if (Math.abs(cross)<1e-10 && (lng-x)*(lng-b)<=0 && (lat-y)*(lat-a)<=0) return null;
        if ((y>lat)!==(a>lat) && lng < x+(lat-y)*(b-x)/(a-y)) inside = !inside;
    }
    return inside;
}

async function zoneAt({lat, lng}, client=db) {
    if (!validPoint([lat, lng])) return null;
    const {rows} = await client.query("SELECT id,slug,name,fee,free_enabled,polygon FROM delivery_zones WHERE is_active AND (slug IN ('near','far','bandabou') OR slug LIKE 'custom-%')");
    const matches = rows.map(z => contains(z.polygon,lat,lng));
    if (matches.includes(null) || matches.filter(Boolean).length!==1) return null;
    const {polygon, ...zone} = rows[matches.indexOf(true)];
    return {...zone, fee:Number(zone.fee)};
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

// Directus stores size and colour stock in a JSON array, not the legacy SKU table.
const key = value => String(value ?? '').trim().toLowerCase().replace(/\s+/g,'');
function reserveVariant(product,item) {
    const rows = product.variants;
    if (!Array.isArray(rows) || !rows.some(v=>v?.size && v.stockQuantity!=null)) return null;
    const variant=rows.find(v=>v && key(v.size)===key(item.size) && key(v.color)===key(item.color));
    if (!variant?.inStock || !Number.isInteger(Number(variant.stockQuantity)) || Number(variant.stockQuantity)<item.quantity)
        throw {statusCode:409,message:'This size or color is unavailable. Please review your cart.'};
    variant.stockQuantity=Number(variant.stockQuantity)-item.quantity;
    variant.inStock=variant.stockQuantity>0;
    product.variantChanged=true;
    return variant;
}

async function restoreStock(client,id) {
    const {rows}=await client.query('SELECT * FROM order_items WHERE order_id=$1 ORDER BY product_id',[id]);
    for (const item of rows) {
        const {rows:[product]}=await client.query(`UPDATE products SET stock_quantity=stock_quantity+$1,
            in_stock=true WHERE id=$2 RETURNING to_jsonb(products)->'variants' AS variants`,[item.quantity,item.product_id]);
        if (!item.reserved_variant || !Array.isArray(product?.variants)) continue;
        const variant=product.variants.find(v=>v && key(v.size)===key(item.size) && key(v.color)===key(item.color));
        if (!variant) throw new Error('Reserved variant missing from catalog');
        variant.stockQuantity=Number(variant.stockQuantity)+item.quantity;
        variant.inStock=true;
        await client.query('UPDATE products SET variants=$1 WHERE id=$2',[JSON.stringify(product.variants),item.product_id]);
    }
}

// Releases unstarted or definitively failed attempts. An unverified bank charge
// must be reconciled with the provider before stock can go back on sale.
async function expireReservations() {
    const client = await db.getClient();
    try {
        await client.query('BEGIN');
        const {rows} = await client.query(`SELECT id FROM orders o WHERE reserved_until<=now()
            AND status IN ('pending','awaiting_payment') AND payment_status IN ('pending','failed')
            AND NOT EXISTS (SELECT 1 FROM payments WHERE order_id=o.id AND method='sentoo'
                AND transaction_id IS NOT NULL AND status='pending')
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

module.exports = {reserveVariant, restoreStock, validPoint, zoneAt, runs, expireReservations};
