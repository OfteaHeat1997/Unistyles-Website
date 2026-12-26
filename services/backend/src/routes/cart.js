const express = require('express');
const { randomUUID } = require('node:crypto');
const { asyncHandler } = require('../middleware/errorHandler');
const { authenticate } = require('../middleware/auth');
const redis = require('../utils/redis');
const db = require('../utils/db');
const { assetUrl } = require('../utils/images');
const { CART_TTL, MAX_ITEM_QUANTITY, MAX_CART_ITEMS } = require('../constants');
const { resolveOrderLine, orderImageId } = require('../utils/orderInventory');

const router = express.Router();
const reject = (message, statusCode = 400) => { throw Object.assign(new Error(message), { statusCode }); };
const validCart = id => typeof id === 'string' && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id);
const clean = value => String(value ?? '').trim().replace(/\s+/g, ' ');
const same = (a, b) => Number(a.productId) === Number(b.productId) &&
    clean(a.size).toUpperCase().replace(/ /g, '') === clean(b.size).toUpperCase().replace(/ /g, '') &&
    clean(a.color).toUpperCase() === clean(b.color).toUpperCase();

function line(input, quantity) {
    const productId = Number(input.productId);
    if (!Number.isSafeInteger(productId) || productId <= 0 ||
        !Number.isInteger(quantity) || quantity < 0 || quantity > MAX_ITEM_QUANTITY) reject('Invalid product or quantity.');
    for (const [k, max] of [['color', 50], ['size', 20]]) {
        if (input[k] != null && (typeof input[k] !== 'string' || input[k].length > max)) reject('Invalid product options.');
    }
    return { productId, size: clean(input.size) || null, color: clean(input.color) || null,
        variantId: null, quantity };
}

function combine(items, input, increment) {
    const found = items.find(row => same(row, input));
    if (found) {
        found.quantity = increment ? Number(found.quantity) + input.quantity : input.quantity;
        if (found.quantity > MAX_ITEM_QUANTITY) reject('Quantity limit reached.');
    } else {
        if (!increment) reject('Item not found in your cart.', 404);
        if (items.length >= MAX_CART_ITEMS) reject('Cart limit reached.');
        items.push({ ...input, addedAt: new Date().toISOString() });
    }
}

async function describe(items, changed, connection) {
    if (!items.length) return { items: [], itemCount: 0, subtotal: 0 };
    const ids = [...new Set(items.map(i => Number(i.productId)))];
    const { rows } = await connection.query(`
        SELECT p.id, p.ref, p.name, p.slug, p.price, p.image, p.gallery, p.variants, p.in_stock, p.size, p.color,
               p.stock_quantity, c.slug AS category_slug
        FROM products p LEFT JOIN categories c ON c.id = p.category_id
        WHERE p.id = ANY($1)`, [ids]);
    const products = new Map(rows.map(p => [Number(p.id), p]));
    const lines = items.map(item => {
        const product = products.get(Number(item.productId));
        let result;
        try {
            result = resolveOrderLine(product, item);
            if (product.stock_quantity != null && items.reduce((total, other) =>
                Number(other.productId) === Number(item.productId) ? total + other.quantity : total, 0) > Number(product.stock_quantity)) {
                reject('Insufficient stock for this selection.', 409);
            }
        } catch (error) {
            // Keep a stale line removable. Never allow the change that caused the overage.
            if (!error.statusCode || changed.some(row => same(row, item))) throw error;
            result = null;
        }
        const variant = product?.variants?.[result?.variantIndex];
        const quantity = Number(item.quantity);
        const price = result?.price ?? Number(product?.price || 0);
        if (result) { item.size = result.size; item.color = result.color; }
        return { ...item, productId: Number(item.productId), name: product?.name || 'Unavailable item',
            ref: product?.ref, sku: result?.productSku, slug: product?.slug, quantity, price,
            image: assetUrl(product && orderImageId(product, item.color)), inStock: Boolean(result),
            stockQuantity: variant?.stockQuantity ?? product?.stock_quantity ?? null,
            subtotal: Math.round(price * 100) * quantity / 100 };
    });
    return { items: lines, itemCount: lines.reduce((n, i) => n + i.quantity, 0),
        subtotal: lines.reduce((n, i) => n + Math.round(i.subtotal * 100), 0) / 100 };
}

// Compare the saved guest snapshot before writing. A concurrent tab must refresh
// instead of silently overwriting another tab's changes.
const storeGuest = `
    if (redis.call('get', KEYS[1]) or '') ~= ARGV[1] then return 0 end
    if ARGV[2] == '[]' then redis.call('del', KEYS[1])
    else redis.call('setex', KEYS[1], ARGV[3], ARGV[2]) end
    return 1`;

async function save(req, res, edit) {
    const userId = req.user?.id;
    const id = req.get('X-Cart-Id') || randomUUID();
    if (!userId && !validCart(id)) reject('Please refresh your cart.');
    const key = 'cart:' + id;
    const client = userId && edit ? await db.getClient() : null;
    let snapshot, items;
    try {
        if (userId) {
            if (client) {
                await client.query('BEGIN');
                await client.query('INSERT INTO carts(user_id,items) VALUES ($1,$2) ON CONFLICT (user_id) DO NOTHING', [userId, '[]']);
            }
            const result = await (client || db).query('SELECT items FROM carts WHERE user_id = $1' +
                (client ? ' FOR UPDATE' : ''), [userId]);
            items = result.rows[0]?.items || [];
        } else {
            snapshot = await redis.get(key);
            items = snapshot ? JSON.parse(snapshot) : [];
            res.setHeader('X-Cart-Id', id);
        }
        const changed = edit ? edit(items) : [];
        const payload = await describe(items, changed, client || db);
        if (client) {
            await client.query('UPDATE carts SET items = $1, updated_at = NOW() WHERE user_id = $2', [JSON.stringify(items), userId]);
            await client.query('COMMIT');
        } else if (edit && !(await redis.eval(storeGuest, 1, key, snapshot || '', JSON.stringify(items), CART_TTL))) {
            reject('Your cart changed. Please refresh it.', 409);
        }
        return payload;
    } catch (err) {
        if (client) await client.query('ROLLBACK');
        throw err;
    } finally { client?.release(); }
}

router.use((req, res, next) => {
    res.setHeader('Cache-Control', 'private, no-store');
    if (req.headers.authorization) return authenticate(req, res, next);
    next();
});

const operation = edit => asyncHandler(async (req, res) => {
    const result = await save(req, res, edit && (items => edit(items, req)));
    res.json(result);
});
router.get('/', operation());
router.post('/add', operation((items, req) => {
    const input = line(req.body, req.body.quantity === undefined ? 1 : req.body.quantity);
    if (!input.quantity) reject('Select at least one unit.');
    combine(items, input, true);
    return [input];
}));
function remove(items, input) {
    const index = items.findIndex(item => same(item, input));
    if (index < 0) reject('Item no longer in cart.', 404);
    items.splice(index, 1);
    return [];
}
router.put('/update', operation((items, req) => {
    const input = line(req.body, req.body.quantity);
    if (!input.quantity) return remove(items, input);
    combine(items, input, false);
    return [input];
}));
router.delete('/remove/:productId', operation((items, req) =>
    remove(items, line({ ...req.query, productId: req.params.productId }, 0))));
router.delete('/clear', operation(items => { items.length = 0; return []; }));
router.post('/merge', asyncHandler(async (req, res) => {
    if (!req.user) reject('Authentication required.', 401);
    const id = req.body.guestCartId;
    if (!validCart(id)) reject('Invalid guest cart.');
    const key = 'cart:' + id;
    const snapshot = await redis.get(key);
    if (!snapshot) return res.json(await save(req, res));
    const guest = JSON.parse(snapshot);
    const claimed = await redis.eval(storeGuest, 1, key, snapshot, '[]', CART_TTL);
    if (!claimed) reject('The guest cart changed. Please refresh.', 409);
    try {
        const result = await save(req, res, items => {
            for (const item of guest) combine(items, line(item, item.quantity), true);
            return guest;
        });
        res.json(result);
    } catch (err) {
        await redis.set(key, snapshot, 'EX', CART_TTL, 'NX');
        throw err;
    }
}));
router.use((err, req, res, next) => {
    if ([400, 401, 404, 409].includes(err.statusCode)) return res.status(err.statusCode).json({ error: err.message });
    next(err);
});
module.exports = router;
