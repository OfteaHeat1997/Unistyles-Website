// ===========================================
// ORDERS ROUTES
// ===========================================

const express = require('express');
const router = express.Router();
const { body, param, query, validationResult } = require('express-validator');
const { asyncHandler } = require('../middleware/errorHandler');
const { optionalAuth, authenticate } = require('../middleware/auth');
const db = require('../utils/db');
const { sendOrderConfirmation, sendWhatsAppNotification, sendOrderStatusUpdate } = require('../utils/notifications');

const { createHash } = require('node:crypto');
const { assetUrl } = require('../utils/images');
const { cents, orderImageId, lockProducts, reserveLine, restoreLine, saveProducts } = require('../utils/orderInventory');
const { discountCents, checkoutTotals } = require('../utils/orderTotals');
const { loadDeliveryCatalog, deliveryQuote } = require('../services/delivery');
const sentoo = require('../services/sentoo');

function orderResponse(order, items) {
    return {
        id: order.id, orderNumber: order.order_number, status: order.status,
        paymentMethod: order.payment_method, paymentStatus: order.payment_status,
        subtotal: Number(order.subtotal), deliveryFee: Number(order.delivery_fee),
        discount: Number(order.discount), total: Number(order.total),
        items, shippingAddress: publicAddress(order.shipping_address),
        deliveryDate: order.delivery_date, deliveryTimeSlot: order.delivery_time_slot, createdAt: order.created_at
    };
}

function publicAddress(value) {
    const { checkoutId, checkoutDigest, ...address } = typeof value === 'string' ? JSON.parse(value) : value;
    return address;
}

function fail(message, statusCode = 409) {
    throw Object.assign(new Error(message), { statusCode });
}

async function orderLines(client, id) {
    const result = await client.query(`
        SELECT product_id AS "productId", product_name AS "productName", product_sku AS "productSku",
               quantity, price, size, color, image_url AS "imageUrl"
        FROM order_items WHERE order_id = $1`, [id]);
    return result.rows.map(item => ({ ...item, price: Number(item.price) }));
}

router.post('/', optionalAuth, [
    body('items').isArray({ min: 1, max: 250 }).withMessage('Please check your cart.'),
    body('items.*.productId').custom(value => (typeof value === 'string' || typeof value === 'number') && /^[1-9]\d*$/.test(String(value)))
        .bail().isInt({ min: 1, max: 2147483647 }).toInt(),
    body('items.*.quantity').custom(value => Number.isSafeInteger(value) && value > 0 && value <= 2147483647),
    body('items.*.size').optional({ nullable: true }).isString().trim().isLength({ max: 20 }),
    body('items.*.color').optional({ nullable: true }).isString().trim().isLength({ max: 50 }),
    body('items.*.price').optional().isFloat({ min: 0 }),
    body('checkoutId').optional().isUUID(),
    body('expected').optional().isObject(),
    body('paymentMethod').isIn(['cod', 'sentoo', 'bank_transfer', 'whatsapp']),
    body('shippingAddress').isObject(),
    body('shippingAddress.name').isString().trim().isLength({ min: 1, max: 200 }),
    body('shippingAddress.phone').isString().trim().matches(/^\+?[\d ().-]{7,19}$/)
        .custom(phone => /^\d{7,15}$/.test(phone.replace(/\D/g, ''))).withMessage('Please check your phone number.'),
    body('shippingAddress.street').isString().trim().isLength({ min: 1, max: 255 }),
    body('shippingAddress.city').isString().trim().isLength({ min: 1, max: 100 }),
    body('shippingAddress.area').isString().trim().isLength({ min: 1, max: 100 }),
    body('shippingAddress.lat').optional({ nullable: true }).isFloat({ min: -90, max: 90 }),
    body('shippingAddress.lng').optional({ nullable: true }).isFloat({ min: -180, max: 180 }),
    body('shippingAddress.landmark').optional({ nullable: true }).isString().isLength({ max: 500 }),
    body('guestEmail').optional().isEmail().isLength({ max: 255 }),
    body('couponCode').optional().isString().trim().isLength({ min: 1, max: 50 }),
    body('notes').optional({ nullable: true }).isString().isLength({ max: 2000 }),
    body('deliveryDate').optional({ nullable: true }).isISO8601(),
    body('deliveryTimeSlot').optional({ nullable: true }).isString().isLength({ max: 50 })
], asyncHandler(async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ error: 'Please check the delivery information and items.', errors: errors.array() });
    if (req.headers.authorization && !req.user) return res.status(401).json({ error: 'Please sign in again before placing your order.' });
    const { items, paymentMethod, shippingAddress, guestEmail, notes, deliveryDate, deliveryTimeSlot,
        couponCode, checkoutId, expected } = req.body;
    const client = await db.getClient();
    const orderItems = [];
    let order;
    try {
        await client.query('BEGIN');
        const { name, phone, street, city, area, landmark, lat, lng } = shippingAddress;
        const address = { name, phone, street, city, area, landmark, lat, lng };
        if (checkoutId) {
            // One logical submission per key even if the HTTP response is lost. No schema change.
            const digest = createHash('sha256').update(JSON.stringify([req.user?.id, req.body])).digest('hex');
            await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [checkoutId]);
            const previous = await client.query("SELECT * FROM orders WHERE shipping_address ->> 'checkoutId' = $1 LIMIT 1", [checkoutId]);
            if (previous.rows.length) {
                const existing = previous.rows[0];
                if (existing.shipping_address.checkoutDigest !== digest) fail('A previous submission has changed. Check your existing order before retrying.');
                const savedItems = await orderLines(client, existing.id);
                await client.query('COMMIT');
                return res.json({ order: orderResponse(existing, savedItems) });
            }
            address.checkoutId = checkoutId;
            address.checkoutDigest = digest;
        }
        if (paymentMethod === 'sentoo' && !sentoo.isCheckoutReady()) fail('Sentoo is currently unavailable. Please choose another method.', 503);

        const products = await lockProducts(client, items.map(item => item.productId));
        for (const item of items) {
            const product = products.get(item.productId);
            const { variantIndex, ...line } = reserveLine(product, item);
            if (item.price != null && cents(item.price) !== cents(line.price)) fail('An item price changed. Please refresh your cart.');
            line.imageUrl = assetUrl(orderImageId(product, line.color)) || (variantIndex < 0 ? line.imageUrl : null);
            orderItems.push(line);
        }
        const { subtotal } = checkoutTotals(orderItems, 0, 0);
        const quote = deliveryQuote(await loadDeliveryCatalog(client), area, subtotal);
        let discountInCents = 0;
        if (couponCode) {
            const result = await client.query(
                'SELECT * FROM coupons WHERE UPPER(code) = UPPER($1) AND is_active = TRUE FOR UPDATE', [couponCode]
            );
            discountInCents = discountCents(result.rows[0], cents(subtotal));
            await client.query('UPDATE coupons SET times_used = times_used + 1 WHERE id = $1', [result.rows[0].id]);
        }
        const { total, discount, deliveryFee } = checkoutTotals(orderItems, quote.fee, discountInCents, expected);
        if (paymentMethod === 'sentoo' && cents(total) < 100) fail('Sentoo requires a minimum of XCG 1.00. Please choose another method.', 400);
        const status = paymentMethod === 'cod' ? 'confirmed' : paymentMethod === 'whatsapp' ? 'pending' : 'awaiting_payment';
        const paymentStatus = paymentMethod === 'cod' ? 'pending_delivery' : 'pending';
        const created = await client.query(`
            INSERT INTO orders (user_id, guest_email, guest_phone, guest_name, payment_method, subtotal, delivery_fee,
                discount, total, shipping_address, delivery_date, delivery_time_slot, notes, delivery_zone_id,
                delivery_lat, delivery_lng, status, payment_status)
            VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)
            RETURNING *`, [
            req.user?.id || null, guestEmail || null, phone, name, paymentMethod, subtotal, deliveryFee,
            discount, total, JSON.stringify(address), deliveryDate || null, deliveryTimeSlot || null,
            notes || null, quote.zone.id, lat ?? null, lng ?? null, status, paymentStatus
        ]);
        order = created.rows[0];
        if (!order?.id || !order.order_number) fail('The store could not issue an order number. Please contact us.', 503);
        for (const item of orderItems) {
            await client.query(`
                INSERT INTO order_items (order_id, product_id, variant_id, product_name, product_sku, quantity, price, size, color, image_url)
                VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`, [
                order.id, item.productId, item.variantId, item.productName, item.productSku,
                item.quantity, item.price, item.size, item.color, item.imageUrl
            ]);
        }
        await saveProducts(client, products);
        await client.query(`INSERT INTO payments (order_id, method, amount, status, transaction_id)
            VALUES ($1,$2,$3,$4,$5)`, [order.id, paymentMethod, total, paymentStatus,
            paymentMethod === 'bank_transfer' ? order.order_number : null]);
        await client.query('COMMIT');
    } catch (error) {
        await client.query('ROLLBACK');
        if (error.statusCode) return res.status(error.statusCode).json({ error: error.message });
        if (['42P01', '42703'].includes(error.code)) {
            console.error('Checkout schema incomplete. Check orders and delivery migration 002.', error.code, error.column || '');
            return res.status(503).json({ error: 'Online ordering is unavailable. Please contact the store.' });
        }
        throw error;
    } finally {
        client.release();
    }

    if (paymentMethod !== 'sentoo') {
        sendOrderConfirmation(order, orderItems).catch(console.error);
        sendWhatsAppNotification(order, orderItems).catch(console.error);
    }
    res.status(201).json({ message: 'Order created successfully', order: orderResponse(order, orderItems) });
}));

// ===========================================
// GET /api/orders
// Get user's orders
// ===========================================
router.get('/',
    authenticate,
    [
        query('page').optional().isInt({ min: 1 }).toInt(),
        query('limit').optional().isInt({ min: 1, max: 50 }).toInt()
    ],
    asyncHandler(async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });
    const { page = 1, limit = 10 } = req.query;
    const offset = (page - 1) * limit;

    const countResult = await db.query(
        'SELECT COUNT(*) as total FROM orders WHERE user_id = $1',
        [req.user.id]
    );

    // Single query with item count (no N+1)
    const result = await db.query(`
        SELECT o.*, COUNT(oi.id) as item_count
        FROM orders o
        LEFT JOIN order_items oi ON o.id = oi.order_id
        WHERE o.user_id = $1
        GROUP BY o.id
        ORDER BY o.created_at DESC
        LIMIT $2 OFFSET $3
    `, [req.user.id, parseInt(limit), offset]);

    const orders = result.rows.map(order => ({
        id: order.id,
        orderNumber: order.order_number,
        status: order.status,
        paymentMethod: order.payment_method,
        paymentStatus: order.payment_status,
        subtotal: parseFloat(order.subtotal),
        deliveryFee: parseFloat(order.delivery_fee),
        discount: parseFloat(order.discount || 0),
        total: parseFloat(order.total),
        itemCount: parseInt(order.item_count),
        createdAt: order.created_at
    }));

    res.json({
        orders,
        pagination: {
            page: parseInt(page),
            limit: parseInt(limit),
            total: parseInt(countResult.rows[0].total),
            totalPages: Math.ceil(countResult.rows[0].total / limit)
        }
    });
}));

// ===========================================
// GET /api/orders/:id
// Get order details
// ===========================================
router.get('/:id',
    authenticate,
    [param('id').isUUID().withMessage('Valid order ID required')],
    asyncHandler(async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
        return res.status(400).json({ errors: errors.array() });
    }
    const { id } = req.params;

    const result = await db.query(
        'SELECT * FROM orders WHERE id = $1',
        [id]
    );

    if (result.rows.length === 0) {
        return res.status(404).json({ error: 'Order not found' });
    }

    const order = result.rows[0];

    // Check authorization — re-verify admin from DB (don't trust JWT claim)
    if (req.user && order.user_id !== req.user.id) {
        const adminCheck = await db.query('SELECT is_admin FROM users WHERE id = $1', [req.user.id]);
        if (!adminCheck.rows[0]?.is_admin) {
            return res.status(403).json({ error: 'Not authorized' });
        }
    }

    // Get items
    const items = await db.query(
        'SELECT * FROM order_items WHERE order_id = $1',
        [order.id]
    );

    // Get payment info
    const payment = await db.query(
        'SELECT * FROM payments WHERE order_id = $1 ORDER BY created_at DESC LIMIT 1',
        [order.id]
    );

    res.json({
        id: order.id,
        orderNumber: order.order_number,
        status: order.status,
        paymentMethod: order.payment_method,
        paymentStatus: order.payment_status,
        subtotal: parseFloat(order.subtotal),
        deliveryFee: parseFloat(order.delivery_fee),
        total: parseFloat(order.total),
        discount: Number(order.discount),
        items: items.rows.map(item => ({
            productId: item.product_id,
            name: item.product_name,
            sku: item.product_sku,
            quantity: item.quantity,
            price: parseFloat(item.price),
            size: item.size,
            color: item.color,
            imageUrl: item.image_url
        })),
        shippingAddress: publicAddress(order.shipping_address),
        deliveryDate: order.delivery_date,
        deliveryTimeSlot: order.delivery_time_slot,
        notes: order.notes,
        payment: payment.rows[0] ? {
            method: payment.rows[0].method,
            status: payment.rows[0].status,
            transactionId: payment.rows[0].transaction_id
        } : null,
        createdAt: order.created_at,
        updatedAt: order.updated_at
    });
}));

// ===========================================
// GET /api/orders/track/:orderNumber
// Track order by order number (public)
// ===========================================
router.get('/track/:orderNumber',
    [param('orderNumber').matches(/^UNI-\d{6}-\d{4}$/).withMessage('Invalid order number format')],
    asyncHandler(async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
        return res.status(400).json({ errors: errors.array() });
    }
    res.set('Cache-Control', 'no-store');
    const { orderNumber } = req.params;

    // Use exact match (=) NOT LIKE to prevent wildcard attacks
    const result = await db.query(
        'SELECT id, order_number, status, payment_status, delivery_date, delivery_time_slot, created_at FROM orders WHERE order_number = $1',
        [orderNumber]
    );

    if (result.rows.length === 0) {
        return res.status(404).json({ error: 'Order not found' });
    }

    const order = result.rows[0];

    res.json({
        orderNumber: order.order_number,
        status: order.status,
        paymentStatus: order.payment_status,
        deliveryDate: order.delivery_date,
        deliveryTimeSlot: order.delivery_time_slot,
        createdAt: order.created_at
    });
}));

// Cancellation and SKU restoration share a single lock with payment settlement.
router.put('/:id/cancel', authenticate, [param('id').isUUID()], asyncHandler(async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });
    const { id } = req.params;
    const client = await db.getClient();
    let order;
    try {
        await client.query('BEGIN');
        const result = await client.query('SELECT * FROM orders WHERE id = $1 FOR UPDATE', [id]);
        order = result.rows[0];
        if (!order) fail('Order not found', 404);
        if (order.user_id !== req.user.id) {
            const admin = await client.query('SELECT is_admin FROM users WHERE id = $1', [req.user.id]);
            if (!admin.rows[0]?.is_admin) fail('Not authorized', 403);
        }
        if (!['pending', 'confirmed', 'awaiting_payment'].includes(order.status) ||
            !['pending', 'pending_delivery', 'failed', 'expired'].includes(order.payment_status)) {
            fail('This order cannot be cancelled online. Please contact the store.');
        }
        const payments = await client.query('SELECT status, method, transaction_id FROM payments WHERE order_id = $1 FOR UPDATE', [id]);
        if (payments.rows.some(p => ['paid', 'refunded'].includes(p.status) ||
            (p.method === 'sentoo' && p.transaction_id && !['failed', 'expired', 'cancelled'].includes(p.status)))) {
            fail('An active payment needs store review before this order can be cancelled.');
        }
        const items = await client.query('SELECT product_id, product_sku, quantity, size, color FROM order_items WHERE order_id = $1', [id]);
        const products = await lockProducts(client, items.rows.map(item => item.product_id));
        for (const item of items.rows) restoreLine(products.get(item.product_id), item);
        await saveProducts(client, products);
        await client.query("UPDATE orders SET status = 'cancelled', payment_status = 'cancelled', updated_at = NOW() WHERE id = $1", [id]);
        await client.query("UPDATE payments SET status = 'cancelled', updated_at = NOW() WHERE order_id = $1", [id]);
        await client.query('COMMIT');
    } catch (error) {
        await client.query('ROLLBACK');
        if (error.statusCode) return res.status(error.statusCode).json({ error: error.message });
        throw error;
    } finally {
        client.release();
    }
    sendOrderStatusUpdate(order, 'cancelled').catch(console.error);
    res.json({ message: 'Order cancelled successfully', orderNumber: order.order_number, status: 'cancelled' });
}));

module.exports = router;
