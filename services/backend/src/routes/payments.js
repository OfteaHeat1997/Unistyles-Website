// ===========================================
// PAYMENTS ROUTES
// ===========================================

const express = require('express');
const router = express.Router();
const { body, param, validationResult } = require('express-validator');
const { asyncHandler } = require('../middleware/errorHandler');
const { paymentAccess } = require('../middleware/orderAccess');
const db = require('../utils/db');
const sentoo = require('../services/sentoo');
const { paymentLink, providerTransition } = require('../services/paymentState');
const { cents } = require('../utils/orderInventory');

router.use((req, res, next) => { res.set('Cache-Control', 'private, no-store'); next(); });


// ===========================================
router.get('/options', (req, res) => res.json({ sentoo: sentoo.isCheckoutReady() }));
// POST /api/payments/cod
// Process Cash on Delivery payment
// ===========================================
router.post('/cod', paymentAccess,
    [body('orderId').isUUID().withMessage('Valid order ID required')],
    asyncHandler(async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
        return res.status(400).json({ errors: errors.array() });
    }
    const { orderId } = req.body;

    // Get order
    const orderResult = await db.query(
        'SELECT * FROM orders WHERE id = $1',
        [orderId]
    );

    if (orderResult.rows.length === 0) {
        return res.status(404).json({ error: 'Order not found' });
    }

    const order = orderResult.rows[0];

    if (order.payment_method !== 'cod' || order.fulfilment !== 'pickup' || order.payment_status !== 'pending_delivery') {
        return res.status(400).json({ error: 'This order is not Cash on Delivery' });
    }

    res.json({
        message: 'Cash at pickup',
        orderNumber: order.order_number,
        paymentStatus: 'pending_delivery',
        instructions: 'Payment will be collected at pickup. Please have exact amount ready.'
    });
}));

// ===========================================
// POST /api/payments/sentoo
// Create Sentoo transaction via Merchant API
// ===========================================
async function startSentoo(req,res,orderId,fromPanel=false) {
    res.set('Cache-Control','private, no-store');
    if (!sentoo.isCheckoutReady()) return res.status(503).json({ error: 'Sentoo unavailable' });
    const client = await db.getClient();
    try {
        await client.query('BEGIN');
        if(fromPanel) await client.query("SELECT set_config('app.actor',$1,true)",[req.user.id]);
        // Serialize simultaneous retries against the same order and payment.
        const { rows: [order] } = await client.query(`
            SELECT o.*, p.transaction_id, p.provider_response, p.id AS payment_id
            FROM orders o JOIN payments p ON p.order_id=o.id
            WHERE o.id=$1 AND (o.reserved_until IS NULL OR o.reserved_until>now()) AND p.method=o.payment_method
              AND (o.payment_method='sentoo' OR ($2::boolean AND o.payment_method='whatsapp' AND p.transaction_id IS NULL))
              AND o.status IN ('pending','awaiting_payment') AND o.payment_status IN ('pending','failed')
              AND p.status=o.payment_status AND p.amount=o.total AND p.currency='XCG' AND o.currency='XCG'
              AND NOT EXISTS (SELECT 1 FROM payments other WHERE other.order_id=o.id AND other.id<>p.id)
            FOR UPDATE OF o, p`, [orderId,fromPanel]);
        if (!order || Number(order.total) < 1) {
            await client.query('ROLLBACK');
            return res.status(409).json({ error: 'Check the order status before paying.' });
        }

        let transactionId = order.transaction_id;
        let { paymentUrl, qrCodeUrl } = order.provider_response || {};
        if (!transactionId || order.payment_status === 'failed') {
            const site = (process.env.SITE_URL || process.env.FRONTEND_URL || 'http://localhost:5173').replace(/\/+$/, '');
            // A WhatsApp payment can return in a different browser. This random
            // reference grants only the current attempt's payment status.
            const returnRef=require('node:crypto').randomUUID();
            const result = await sentoo.createTransaction({
                amount: cents(order.total),
                description: 'Order ' + order.order_number, currency: 'XCG',
                returnUrl: site + '/payment/callback?orderId=' + orderId + '&ref=' + returnRef + '&attempt=',
                expires: order.reserved_until?.toISOString(), customer: order.guest_name || order.order_number
            });
            ({ transactionId, paymentUrl, qrCodeUrl } = result);
            if (typeof transactionId !== 'string' || !transactionId || !paymentUrl) throw new Error('Incomplete payment response');
            paymentUrl = paymentLink(sentoo.PAY_BASE, transactionId, paymentUrl);
            await client.query(`UPDATE payments SET method='sentoo',transaction_id=$1, provider_response=$2, status='pending'
                WHERE id=$3`, [transactionId, { paymentUrl, qrCodeUrl, returnRef }, order.payment_id]);
            await client.query("UPDATE orders SET payment_method='sentoo',payment_status='pending',status='awaiting_payment' WHERE id=$1", [orderId]);
        }
        await client.query('COMMIT');
        res.json({ orderNumber: order.order_number, transactionId, qrCodeUrl,
            paymentUrl: paymentLink(sentoo.PAY_BASE, transactionId, paymentUrl),
            amount: Number(order.total), currency: 'XCG' });
    } catch (error) {
        await client.query('ROLLBACK');
        if (error.severity && error.code) throw error; // Let the shared handler translate database failures.
        res.status(502).json({ error: 'Could not start payment. Retry from this order.' });
    } finally {
        client.release();
    }
}
router.post('/sentoo',paymentAccess,asyncHandler((req,res)=>startSentoo(req,res,req.body.orderId)));
router.startFromPanel=asyncHandler((req,res)=>startSentoo(req,res,req.params.id,true));

// Serialize terminal updates and ignore callbacks for superseded attempts.
async function reconcile(transactionId, io) {
    const { status } = await sentoo.fetchStatus(transactionId);
    const paymentStatus = providerTransition(status);
    if (!paymentStatus) return;
    const { rows: [order] } = await db.query(`
        WITH changed AS (
            UPDATE orders o SET payment_status=$2::text,
                status=CASE WHEN $2='paid' THEN 'confirmed' ELSE o.status END
            FROM payments p WHERE o.id=p.order_id AND p.method='sentoo'
                AND p.transaction_id=$1 AND o.payment_method='sentoo' AND o.payment_status='pending'
                AND p.amount=o.total AND p.currency='XCG' AND o.currency='XCG' AND p.status='pending'
                AND NOT EXISTS (SELECT 1 FROM payments other WHERE other.transaction_id=$1 AND other.id<>p.id)
                AND o.status IN ('pending','awaiting_payment')
            RETURNING o.*
        ), settled AS (
            UPDATE payments SET status=$2::text,updated_at=NOW() WHERE transaction_id=$1 AND method='sentoo'
            AND order_id IN (SELECT id FROM changed)
        ) SELECT * FROM changed`, [transactionId, paymentStatus]);
    if (!order) return;
    io?.to('order:' + order.id).emit('payment-update', { orderId: order.id, status: paymentStatus });
    if (paymentStatus === 'paid') require('../services/trackingNotice').notify(order,'confirmed').catch(()=>console.warn('Payment notification failed'));
}

router.post('/sentoo/webhook', async (req, res) => {
    const id = req.body?.transaction_id;
    try {
        if (typeof id === 'string' && id && sentoo.isCheckoutReady()) {
            const match = await db.query("SELECT id FROM payments WHERE method='sentoo' AND transaction_id=$1 AND status='pending'", [id]);
            if (match.rowCount === 1) await reconcile(id, req.app.get('io'));
        }
    } catch {
        console.warn('Sentoo verification unavailable. Status check will retry.');
    }
    res.json({ success: true });
});

async function callbackAccess(req,res,next) {
    res.set('Cache-Control','private, no-store');
    const ref=req.get('X-Payment-Return');
    if(ref && /^[a-f0-9-]{36}$/i.test(ref) && /^[a-f0-9-]{36}$/i.test(req.params.orderId)){
        req.returnRef=ref;
        return next();
    }
    return next('route');
}
router.get('/:orderId/sentoo-status', callbackAccess, asyncHandler(checkSentoo));
router.get('/:orderId/sentoo-status',paymentAccess,asyncHandler(checkSentoo));
async function checkSentoo(req,res) {
    const lookup = async () => (await db.query(`SELECT p.transaction_id, o.order_number, o.status, o.payment_status
        FROM payments p JOIN orders o ON p.order_id=o.id
        WHERE p.order_id=$1 AND p.method='sentoo'
          AND ($2::text IS NULL OR p.provider_response->>'returnRef'=$2)`, [req.params.orderId,req.returnRef||null])).rows[0];
    let order = await lookup();
    if (!order) return res.status(404).json({ error: 'Sentoo payment not found' });

    // Reserve most of the provider's 10 checks/hour for webhook verification.
    if (order.transaction_id && order.payment_status === 'pending' && sentoo.isCheckoutReady()) {
        const redis = require('../utils/redis');
        const key = 'sentoo:poll:' + order.transaction_id;
        if (await redis.set(key, '1', 'EX', 600, 'NX')) {
            try {
                await reconcile(order.transaction_id, req.app.get('io'));
                order = await lookup();
            } catch {
                console.warn('Sentoo verification pending');
            }
        }
    }
    if(!order) return res.sendStatus(404);
    if(req.returnRef) return res.json({paymentStatus:order.payment_status});
    res.json({ orderNumber: order.order_number, orderStatus: order.status,
        paymentStatus: order.payment_status, transactionId: order.transaction_id,
        sentooStatus: order.payment_status === 'paid' ? 'success' : order.payment_status });
}

// POST /api/payments/bank-transfer
// Process bank transfer payment
// ===========================================
router.post('/bank-transfer', paymentAccess,
    [body('orderId').isUUID().withMessage('Valid order ID required')],
    asyncHandler(async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
        return res.status(400).json({ errors: errors.array() });
    }
    const { orderId } = req.body;

    // Get order
    const orderResult = await db.query(
        'SELECT * FROM orders WHERE id = $1',
        [orderId]
    );

    if (orderResult.rows.length === 0) {
        return res.status(404).json({ error: 'Order not found' });
    }

    const order = orderResult.rows[0];

    if (order.payment_method !== 'bank_transfer' || order.payment_status !== 'pending') {
        return res.status(400).json({ error: 'This order is not using bank transfer' });
    }

    // Generate payment reference
    const paymentReference = order.order_number;

    res.json({
        message: 'Bank transfer instructions',
        orderNumber: order.order_number,
        paymentReference,
        amount: parseFloat(order.total),
        currency: 'XCG',
        instructions: [
            '1. Request verified account details via WhatsApp before transferring',
            `2. Use reference: ${paymentReference}`,
            '3. Send transfer confirmation via WhatsApp',
            '4. Order will be processed after payment verification'
        ]
    });
}));

// ===========================================
// GET /api/payments/:orderId/status
// Check payment status
// ===========================================
router.get('/:orderId/status', paymentAccess,
    [param('orderId').isUUID().withMessage('Valid order ID required')],
    asyncHandler(async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
        return res.status(400).json({ errors: errors.array() });
    }
    const { orderId } = req.params;

    const result = await db.query(`
        SELECT p.*, o.order_number, o.status as order_status
        FROM payments p
        JOIN orders o ON p.order_id = o.id
        WHERE p.order_id = $1
        ORDER BY p.created_at DESC
        LIMIT 1
    `, [orderId]);

    if (result.rows.length === 0) {
        return res.status(404).json({ error: 'Payment not found' });
    }

    const payment = result.rows[0];

    res.json({
        orderNumber: payment.order_number,
        orderStatus: payment.order_status,
        paymentStatus: payment.status,
        method: payment.method,
        amount: parseFloat(payment.amount),
        transactionId: payment.transaction_id,
        createdAt: payment.created_at,
        updatedAt: payment.updated_at
    });
}));

module.exports = router;
