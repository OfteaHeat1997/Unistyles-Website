// ===========================================
// ORDERS ROUTES
// ===========================================

const express = require('express');
const router = express.Router();
router.use((req, res, next) => { res.set('Cache-Control', 'private, no-store'); next(); });
const { body, param, query, validationResult } = require('express-validator');
const { asyncHandler } = require('../middleware/errorHandler');
const { optionalAuth, authenticate } = require('../middleware/auth');
const { issueGuestCookie, ownsOrder } = require('../middleware/orderAccess');
const { zoneAt, restoreStock } = require('../services/fulfilment');
const { cents, lockProducts, reserveLine, saveProducts, orderImageId } = require('../utils/orderInventory');
const { checkoutTotals, discountCents } = require('../utils/orderTotals');
const { assetUrl } = require('../utils/images');
const { deliveryCost } = require('../services/delivery');
const { randomInt } = require('node:crypto');
const { getFreeShippingThreshold } = require('./delivery');
const sentoo = require('../services/sentoo');
const db = require('../utils/db');
const { sendOrderConfirmation, sendWhatsAppNotification, sendOrderStatusUpdate } = require('../utils/notifications');

// ===========================================
// POST /api/orders
// Create new order
// ===========================================
router.post('/',
    optionalAuth,
    (req,res,next)=>{
        if (req.body.fulfilment==='pickup') {
            const { name,phone,whatsapp }=req.body.shippingAddress || {};
            req.body.shippingAddress={name,phone,whatsapp,street:'Pickup',city:'Curaçao',area:'Pickup'};
        }
        next();
    },
    [
        body('guestEmail').optional().isString().bail().isEmail(),
        body('fulfilment').isIn(['pickup','delivery']),
        body('runId').optional().isInt({min:1}).toInt(),
        body('expectedTotal').isFloat({min:0}).toFloat(),
        body('items').isArray({ min: 1, max: 250 }).withMessage('At least one item required'),
        body('items.*.quantity').isInt({ min: 1, max: 999 }).toInt(),
        body('items.*.productId').isInt({ min: 1, max: 2147483647 }).toInt(),
        body('items.*.size').optional({nullable:true}).isString().trim().isLength({max:20}),
        body('items.*.color').optional({nullable:true}).isString().trim().isLength({max:50}),
        body('items.*.price').optional().isFloat({min:0}),
        body('couponCode').optional({nullable:true}).isString().trim().isLength({max:50}),
        body('expected').optional().isObject(),
        body('shippingAddress.area').isString().trim().notEmpty(),
        body('paymentMethod').isIn(['cod', 'sentoo', 'bank_transfer', 'whatsapp']),
        body('shippingAddress.name').isString().trim().isLength({ min: 1, max: 200 }),
        body('shippingAddress.phone').isString().trim().matches(/^\+?[0-9 ()-]{7,20}$/)
            .custom(v=>/^\d{7,15}$/.test(v.replace(/\D/g,''))),
        body('shippingAddress.whatsapp').optional().isString().matches(/^[+]?[0-9]{7,15}$/),
        body('shippingAddress.street').isString().trim().notEmpty(),
        body('shippingAddress.city').notEmpty(),
        body('shippingAddress.lat').optional({ nullable: true }).isFloat({ min: 12, max: 12.45 }).toFloat(),
        body('shippingAddress.lng').optional({ nullable: true }).isFloat({ min: -69.25, max: -68.7 }).toFloat(),
        body('notes').optional({ nullable: true }).isString(),
        body('shippingAddress.landmark').optional({ nullable: true }).isString()
    ],
    asyncHandler(async (req, res) => {
        const errors = validationResult(req);
        if (!errors.isEmpty()) {
            return res.status(400).json({ errors: errors.array() });
        }

        if (req.headers.authorization && !req.user) {
            return res.status(401).json({ error: 'Session expired. Sign in again before ordering.' });
        }

        const {
            items,
            paymentMethod,
            shippingAddress,
            notes,
            guestEmail,
            couponCode
        } = req.body;

        // ===========================================
        // Use a DB transaction with row-level locking
        // to prevent two customers from buying the last item
        // ===========================================
        if (paymentMethod === 'sentoo' && !sentoo.isCheckoutReady())
            return res.status(503).json({ error: 'Sentoo unavailable. Please choose another method.' });
        const pickup = req.body.fulfilment==='pickup';
        if (!pickup && (paymentMethod==='cod' || !shippingAddress.landmark?.trim()))
            return res.status(400).json({error:'Delivery requires prepayment and a landmark.'});
        if(req.body.runId===undefined){
            if(!pickup || req.body.coordinatePickup!==true)
                return res.status(400).json({error:'Choose an available time.'});
            const {rows:[store]}=await db.query(`SELECT value->>'address' AS address FROM settings
                WHERE key='dispatch_policy' AND NOT EXISTS(SELECT FROM delivery_runs WHERE area='pickup')`);
            if(!store?.address) return res.status(409).json({error:'Refresh to choose a pickup time.'});
            shippingAddress.street=store.address;
        }
        const client = await db.getClient();

        let order;
        const orderItems = [];

        try {
            await client.query('BEGIN');
            const channel=req.body.channel || 'web';
            if(channel!=='web' && (!['WhatsApp','Facebook','Instagram','Direct'].includes(channel) ||
                !req.user || !(await client.query('SELECT id FROM users WHERE id=$1 AND is_admin',[req.user.id])).rowCount))
                throw {statusCode:403,message:'Staff only'};
            await client.query("SELECT set_config('app.actor',$1,true)",[req.user?.id || 'guest']);
            const key=req.body.checkoutKey;
            if(typeof key!=='string' || !/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(key))
                throw {statusCode:400,message:'Refresh checkout and try again.'};
            await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[key]);
            if((await client.query('SELECT 1 FROM orders WHERE checkout_key=$1',[key])).rowCount)
                throw {statusCode:409,message:'Order already placed. Check your confirmation before ordering again.'};


            const products = await lockProducts(client, items.map(item => item.productId));
            for (const item of items) {
                const product = products.get(item.productId);
                const { variantIndex, ...line } = reserveLine(product, item);
                if (item.price != null && cents(item.price) !== cents(line.price)) {
                    throw { statusCode: 409, message: 'A price changed. Please refresh your cart.' };
                }
                line.imageUrl = assetUrl(orderImageId(product, line.color)) || (variantIndex < 0 ? line.imageUrl : null);
                orderItems.push({ ...line, reservedVariant: variantIndex >= 0, brand: product.brand, unitCost: product.cost_price });
            }

            const { subtotal } = checkoutTotals(orderItems, 0, 0);
            let couponId = null, discountInCents = 0;
            if (couponCode) {
                const couponResult = await client.query(
                    'SELECT * FROM coupons WHERE UPPER(code) = UPPER($1) AND is_active = TRUE FOR UPDATE', [couponCode]
                );
                const coupon = couponResult.rows[0];
                discountInCents = discountCents(coupon, cents(subtotal));
                couponId = coupon.id;
                await client.query('UPDATE coupons SET times_used = times_used + 1 WHERE id = $1', [couponId]);
            }
            const net = (cents(subtotal) - discountInCents) / 100;
            const zone = pickup ? null : await zoneAt(shippingAddress, client);
            if (!pickup && !zone) throw { statusCode:422, message:'Pin outside confirmed coverage. Contact us for a quote.' };
            if (zone) shippingAddress.area=zone.name;
            const zoneId = zone?.id || null;
            const fee = pickup ? 0 : deliveryCost(zone, net, await getFreeShippingThreshold(client)).fee;
            const { total, discount, deliveryFee } = checkoutTotals(orderItems, fee, discountInCents, req.body.expected);
            if (req.body.expectedTotal !== undefined && req.body.expectedTotal !== total)
                throw { statusCode: 409, message: 'Price or discount changed. Refresh your cart before paying.' };
            if (paymentMethod === 'sentoo' && total < 1)
                throw { statusCode: 400, message: 'Sentoo requires at least XCG 1.' };
            const paymentStatus = paymentMethod === 'cod' ? 'pending_delivery' : 'pending';
            const status = ['bank_transfer', 'sentoo'].includes(paymentMethod) ? 'awaiting_payment' : 'pending';

            // Create order
            const orderResult = await client.query(`
                INSERT INTO orders (
                    user_id, guest_email, guest_phone, guest_name,
                    payment_method, subtotal, delivery_fee, discount, total,
                    shipping_address, status, payment_status, notes,
                    delivery_zone_id, delivery_lat, delivery_lng, fulfilment, run_id, reserved_until, coupon_id, handoff_code, checkout_key, channel
                )
                VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, CASE WHEN $5::varchar='cod' THEN NULL ELSE NOW()+interval '30 minutes' END, $19, $20, $21, $22)
                RETURNING *
            `, [
                channel==='web' ? req.user?.id || null : null,
                guestEmail || null,
                shippingAddress.phone,
                shippingAddress.name,
                paymentMethod,
                subtotal,
                deliveryFee,
                discount,
                total,
                JSON.stringify(shippingAddress),
                status,
                paymentStatus,
                notes || null,
                zoneId,
                shippingAddress.lat || null,
                shippingAddress.lng || null, req.body.fulfilment, req.body.runId, couponId, String(randomInt(100000,1000000)), key,channel
            ]);

            order = orderResult.rows[0];
            if (!order?.id || !order.order_number) throw { statusCode: 503, message: 'Unable to issue an order number.' };

            // Insert order items and deduct stock (inside same transaction)
            for (const item of orderItems) {
                await client.query(`
                    INSERT INTO order_items (
                        order_id, product_id, variant_id, product_name,
                        product_sku, quantity, price, size, color, image_url, reserved_variant,brand,unit_cost
                    )
                    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11,$12,$13)
                `, [
                    order.id,
                    item.productId,
                    item.variantId,
                    item.productName,
                    item.productSku,
                    item.quantity,
                    item.price,
                    item.size,
                    item.color,
                    item.imageUrl, item.reservedVariant,item.brand,item.unitCost
                ]);

            }
            await saveProducts(client, products);

            // Create initial payment record
            await client.query(`
                INSERT INTO payments (order_id, method, amount, status, transaction_id)
                VALUES ($1, $2, $3, $4, $5)
            `, [order.id, paymentMethod, total, paymentStatus, paymentMethod === 'bank_transfer' ? order.order_number : null]);

            // All good — commit the transaction
            await client.query('COMMIT');

        } catch (err) {
            // Something failed — roll back everything (order, items, stock changes)
            await client.query('ROLLBACK');

            if (err.statusCode) {
                return res.status(err.statusCode).json({ error: err.message });
            }
            throw err; // Re-throw unexpected errors to asyncHandler
        } finally {
            client.release();
        }

        // Send notifications without blocking checkout.
        sendOrderConfirmation(order, orderItems).catch(console.error);
        sendWhatsAppNotification(order, orderItems).catch(console.error);

        if(!req.body.channel || req.body.channel==='web') issueGuestCookie(res, order);
        res.status(201).json({
            message: 'Order created successfully',
            order: {
                id: order.id,
                orderNumber: order.order_number,
                status: order.status,
                paymentMethod: order.payment_method,
                paymentStatus: order.payment_status,
                subtotal: parseFloat(order.subtotal),
                deliveryFee: parseFloat(order.delivery_fee),
                discount: Number(order.discount || 0),
                total: parseFloat(order.total),
                items: orderItems.map(({unitCost,reservedVariant,...item})=>item),
                shippingAddress: typeof order.shipping_address === 'string' ? JSON.parse(order.shipping_address) : order.shipping_address,
                deliveryDate: order.delivery_date,
                deliveryTimeSlot: order.delivery_time_slot,
                createdAt: order.created_at
            }
        });
    })
);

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
    optionalAuth,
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
    if (!ownsOrder(req, order)) {
        if (!req.user) return res.status(403).json({ error: 'Order access required' });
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
        discount: Number(order.discount || 0),
        total: parseFloat(order.total),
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
        shippingAddress: typeof order.shipping_address === 'string' ? JSON.parse(order.shipping_address) : order.shipping_address,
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
// Private tracking for the owner or guest receipt holder
// ===========================================
router.get('/track/:orderNumber', optionalAuth,
    [param('orderNumber').matches(/^UNI-\d{6}-\d{4}$/).withMessage('Invalid order number format')],
    asyncHandler(async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
        return res.status(400).json({ errors: errors.array() });
    }
    const { orderNumber } = req.params;
    res.set('Cache-Control', 'private, no-store');

    // Use exact match (=) NOT LIKE to prevent wildcard attacks
    const result = await db.query(
        'SELECT id, user_id, fulfilment, packing_stage,retry_state,retry_fee, dispatch_decision, appointment, exception, (SELECT closed FROM run_calendar WHERE id=orders.run_id) AS closed, handoff_code, customer_issue, reserved_until, shipping_address, total, payment_method, order_number, status, payment_status, delivery_date::text, delivery_time_slot, created_at FROM orders WHERE order_number = $1',
        [orderNumber]
    );

    const order = result.rows[0];
    const readOnly=order && !ownsOrder(req,order);
    if (!order || (readOnly && !require('../middleware/orderAccess').viewLink(req,res,order))) return res.status(404).json({error:'Sign in or use the private order link.'});
    if (req.get('X-Receipt') && !readOnly) issueGuestCookie(res,order);
    const driver=order.status==='shipped' && !order.closed && order.fulfilment==='delivery'
        ? await require('../services/tracking').position(order.id).catch(()=>null) : null;
    const history=await db.query('SELECT recorded_at,stage,retry_fee,retry_state,status,payment,scheduled::text,slot,exception,decision,appointment FROM fulfilment_events WHERE order_id=$1 ORDER BY id',[order.id]);
    res.json({
        stage:order.packing_stage,retryState:order.retry_state,retryFee:order.retry_fee,decision:order.dispatch_decision, appointment:order.closed?null:order.appointment, driver,readOnly,
        address:order.shipping_address, total:Number(order.total), paymentMethod:order.payment_method, id:order.id,
        fulfilment:order.fulfilment, exception:order.closed ? 'reschedule' : order.exception, history:history.rows, issue:order.customer_issue,
        code:readOnly || ['cancelled','delivered'].includes(order.status)?null:order.handoff_code, reservedUntil:order.reserved_until,
        orderNumber: order.order_number,
        status: order.status,
        paymentStatus: order.payment_status,
        deliveryDate: order.closed ? null : order.delivery_date,
        deliveryTimeSlot: order.delivery_time_slot,
        createdAt: order.created_at
    });
}));

// ===========================================
// PUT /api/orders/:id/cancel
// Cancel an order and restore stock
// ===========================================
router.put('/:id/cancel',
    optionalAuth,
    [param('id').isUUID().withMessage('Valid order ID required')],
    asyncHandler(async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
        return res.status(400).json({ errors: errors.array() });
    }
    const { id } = req.params;

    // Get the order
    const orderResult = await db.query('SELECT * FROM orders WHERE id = $1', [id]);
    if (orderResult.rows.length === 0) {
        return res.status(404).json({ error: 'Order not found' });
    }

    const order = orderResult.rows[0];

    // Check authorization
    if (!ownsOrder(req, order) && !(req.user && (await db.query(
        'SELECT is_admin FROM users WHERE id=$1', [req.user.id])).rows[0]?.is_admin)) {
        return res.status(403).json({ error: 'Not authorized' });
    }

    // Only allow cancellation of pending/confirmed orders (not shipped/delivered)
    const cancellableStatuses = ['pending', 'confirmed', 'awaiting_payment'];
    if (!cancellableStatuses.includes(order.status)) {
        return res.status(400).json({
            error: `Cannot cancel order with status "${order.status}". Only pending, confirmed, or awaiting payment orders can be cancelled.`
        });
    }

    // Use a transaction to cancel + restore stock atomically
    const client = await db.getClient();
    try {
        await client.query('BEGIN');

        await client.query("SELECT set_config('app.actor',$1,true)",[req.user?.id || 'guest']);
        // Wait for any in-flight Sentoo initialization before checking its transaction.
        await client.query('SELECT id FROM orders WHERE id=$1 FOR UPDATE', [id]);
        const changed = await client.query(`UPDATE orders SET status='cancelled', payment_status='cancelled'
            WHERE id=$1 AND status=ANY($2) AND payment_status IN ('pending','pending_delivery','failed')
            AND NOT EXISTS (SELECT 1 FROM payments WHERE order_id=$1 AND
                (status IN ('paid','refunded') OR (method='sentoo' AND transaction_id IS NOT NULL AND status <> 'failed')))
            RETURNING id`, [id, cancellableStatuses]);
        if (!changed.rowCount) {
            await client.query('ROLLBACK');
            return res.status(409).json({ error: 'Check payment or contact the store before cancelling.' });
        }

        // Update payment status
        await client.query(
            'UPDATE payments SET status = $1, updated_at = NOW() WHERE order_id = $2',
            ['cancelled', id]
        );

        await restoreStock(client,id);

        await client.query('COMMIT');
    } catch (err) {
        await client.query('ROLLBACK');
        if (err.statusCode) return res.status(err.statusCode).json({ error: err.message });
        throw err;
    } finally {
        client.release();
    }

    // Send cancellation notification (non-blocking)
    sendOrderStatusUpdate(order, 'cancelled').catch(console.error);

    res.json({
        message: 'Order cancelled successfully',
        orderNumber: order.order_number,
        status: 'cancelled'
    });
}));

router.post('/:id/redelivery',optionalAuth,asyncHandler(async(req,res)=>{
    const {rows:[order]}=await db.query('SELECT id,user_id FROM orders WHERE id=$1',[req.params.id]);
    if (!order || !ownsOrder(req,order)) return res.sendStatus(404);
    const {accept,amount}=req.body;
    if(typeof accept!=='boolean'||!Number.isFinite(amount)) return res.sendStatus(400);
    const result=await db.query(`UPDATE orders SET retry_state=$2 WHERE id=$1 AND retry_state='proposed'
        AND retry_fee=$3 AND status='processing'`,[order.id,accept?'accepted':'declined',amount]);
    res.sendStatus(result.rowCount ? 200 : 409);
}));

router.post('/:id/issue',optionalAuth,asyncHandler(async(req,res)=>{
    const issue=req.body.issue;
    if (!['missing','wrong','damaged','defective','exchange'].includes(issue)) return res.sendStatus(400);
    const {rows:[order]}=await db.query('SELECT id,user_id FROM orders WHERE id=$1',[req.params.id]);
    if (!order || !ownsOrder(req,order)) return res.sendStatus(404);
    const result=await db.query("UPDATE orders SET customer_issue=$2 WHERE id=$1 AND status='delivered' AND customer_issue IS NULL",[order.id,issue]);
    res.sendStatus(result.rowCount ? 201 : 409);
}));

module.exports = router;
