// ===========================================
// PAYMENTS ROUTES
// ===========================================

const express = require('express');
const router = express.Router();
const { body, param, validationResult } = require('express-validator');
const { asyncHandler } = require('../middleware/errorHandler');
const db = require('../utils/db');
const sentoo = require('../services/sentoo');
const { sendOrderConfirmation, sendWhatsAppNotification } = require('../utils/notifications');

const { cents } = require('../utils/orderInventory');
const { paymentView, canStartPayment, providerTransition } = require('../services/paymentState');

function fail(message, statusCode = 409) {
    throw Object.assign(new Error(message), { statusCode });
}

function paymentHandler(fn) {
    return asyncHandler(async (req, res) => {
        const errors = validationResult(req);
        if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });
        res.set('Cache-Control', 'no-store');
        try {
            const result = await fn(req);
            res.json(result);
        } catch (error) {
            if (error.statusCode) return res.status(error.statusCode).json({ error: error.message });
            throw error;
        }
    });
}

// Orders already create a payment record atomically. These endpoints only return
// instructions and must never reset a paid, shipped or cancelled order.
function instructions(method) {
    return paymentHandler(async req => {
        const result = await db.query('SELECT order_number, status, payment_status, payment_method, total FROM orders WHERE id = $1', [req.body.orderId]);
        const order = result.rows[0];
        if (!order) fail('Order not found', 404);
        if (order.payment_method !== method || !canStartPayment(order)) fail('This order is not awaiting this payment.');
        const bank = method === 'bank_transfer';
        return {
            orderNumber: order.order_number, paymentStatus: order.payment_status, amount: Number(order.total), currency: 'XCG',
            paymentReference: bank ? order.order_number : undefined,
            instructions: bank ? ['Contact the store for verified bank details.', 'Use your order number as the transfer reference.']
                : 'Payment will be collected upon delivery.'
        };
    });
}
router.post('/cod', [body('orderId').isUUID()], instructions('cod'));
router.post('/bank-transfer', [body('orderId').isUUID()], instructions('bank_transfer'));

async function withSentoo(orderId, action) {
    const client = await db.getClient();
    try {
        await client.query('BEGIN');
        const result = await client.query("SELECT * FROM orders WHERE id = $1 AND payment_method = 'sentoo' FOR UPDATE", [orderId]);
        const order = result.rows[0];
        if (!order) fail('Sentoo order not found', 404);
        const payments = await client.query(`SELECT * FROM payments WHERE order_id = $1 AND method = 'sentoo'
            ORDER BY created_at DESC LIMIT 1 FOR UPDATE`, [orderId]);
        const payment = payments.rows[0];
        if (!payment) fail('Sentoo payment not found', 404);
        if (cents(payment.amount) !== cents(order.total) || order.currency !== 'XCG' || payment.currency !== 'XCG') {
            fail('Payment details need store review.');
        }
        const data = await action(client, order, payment);
        await client.query('COMMIT');
        return data;
    } catch (error) {
        await client.query('ROLLBACK');
        throw error;
    } finally {
        client.release();
    }
}

router.post('/sentoo', [body('orderId').isUUID()], paymentHandler(async req => {
    if (!sentoo.isCheckoutReady()) fail('Sentoo payments are unavailable.', 503);
    return withSentoo(req.body.orderId, async (client, order, payment) => {
        if (!canStartPayment(order) || ['paid', 'cancelled', 'refunded'].includes(payment.status)) {
            fail('Check this order’s payment status before continuing.');
        }
        // Never start another charge on an unverified, possibly active transaction.
        if (payment.transaction_id && !['expired', 'cancelled'].includes(payment.provider_response?.status)) {
            return paymentView(order, payment, sentoo.PAY_BASE);
        }
        const amount = cents(order.total);
        if (amount < 100) fail('The minimum Sentoo amount is XCG 1.00.', 400);
        const site = process.env.SITE_URL || 'http://localhost:5173';
        const returnUrl = new URL('/payment/callback', site);
        returnUrl.searchParams.set('orderId', order.id);
        returnUrl.searchParams.set('attempt', '');
        let created;
        try {
            created = await sentoo.createTransaction({
                amount, description: 'Order ' + order.order_number, currency: 'XCG',
                returnUrl: returnUrl.href, customer: order.guest_name || order.order_number
            });
        } catch {
            fail('Could not start Sentoo. Retry payment for this same order.', 502);
        }
        if (!created.transactionId) fail('No payment reference was returned. Please contact the store.', 502);
        const provider = { status: 'issued', paymentUrl: created.paymentUrl, qrCodeUrl: created.qrCodeUrl };
        await client.query(`UPDATE payments SET transaction_id = $1, provider_response = $2,
            status = 'pending', updated_at = NOW() WHERE id = $3`, [created.transactionId, JSON.stringify(provider), payment.id]);
        await client.query("UPDATE orders SET payment_status = 'pending', updated_at = NOW() WHERE id = $1", [order.id]);
        return paymentView({ ...order, payment_status: 'pending' }, {
            ...payment, status: 'pending', transaction_id: created.transactionId, provider_response: provider
        }, sentoo.PAY_BASE);
    });
}));

async function verifyPayment(req, orderId, webhookTransaction) {
    let event;
    const data = await withSentoo(orderId, async (client, order, payment) => {
        const view = () => paymentView(order, payment, sentoo.PAY_BASE);
        if (!canStartPayment(order) || !payment.transaction_id || payment.status === 'paid' ||
            (webhookTransaction && payment.transaction_id !== webhookTransaction)) return view();
        const provider = payment.provider_response || {};
        if (['cancelled', 'expired'].includes(provider.status)) return view();
        // Keep background polls well below the provider's limit. Webhooks trigger a fresh verification.
        if (!webhookTransaction && Date.now() - Number(provider.lastCheckedAt || 0) < 8 * 60 * 1000) return view();
        if (!sentoo.isCheckoutReady()) fail('Payment verification is unavailable. Please try again later.', 503);
        let status;
        try {
            status = (await sentoo.fetchStatus(payment.transaction_id)).status;
        } catch {
            fail('We could not verify this payment. Please check again later.', 502);
        }
        const transition = providerTransition(status);
        payment.provider_response = { ...provider, status, lastCheckedAt: Date.now() };
        payment.status = transition || payment.status;
        await client.query('UPDATE payments SET status = $1, provider_response = $2, updated_at = NOW() WHERE id = $3',
            [payment.status, JSON.stringify(payment.provider_response), payment.id]);
        if (transition) {
            order.payment_status = transition;
            if (transition === 'paid') order.status = 'confirmed';
            await client.query('UPDATE orders SET status = $1, payment_status = $2, updated_at = NOW() WHERE id = $3',
                [order.status, order.payment_status, order.id]);
            event = { order, status: transition };
        }
        return view();
    });
    if (event) {
        const { order, status } = event;
        req.app.get('io')?.to('order:' + orderId).emit('payment-update', { orderId, status, orderStatus: order.status });
        if (status === 'paid') {
            db.query('SELECT * FROM order_items WHERE order_id = $1', [orderId]).then(({ rows }) =>
                Promise.all([sendOrderConfirmation(order, rows), sendWhatsAppNotification(order, rows)])
            ).catch(() => console.error('Could not send paid order notification.'));
        }
    }
    return data;
}

router.post('/sentoo/webhook', async (req, res) => {
    try {
        const id = req.body?.transaction_id;
        if (typeof id === 'string' && id) {
            const result = await db.query("SELECT order_id FROM payments WHERE transaction_id = $1 AND method = 'sentoo'", [id]);
            if (result.rows.length === 1) await verifyPayment(req, result.rows[0].order_id, id);
        }
    } catch (error) {
        console.error('Could not process Sentoo notification.', error.code || error.statusCode || 'unknown');
    }
    return res.status(200).json({ success: true });
});

router.get('/:orderId/sentoo-status', [param('orderId').isUUID()], paymentHandler(req => verifyPayment(req, req.params.orderId)));

// ===========================================
// GET /api/payments/:orderId/status
// Check payment status
// ===========================================
router.get('/:orderId/status',
    [param('orderId').isUUID().withMessage('Valid order ID required')],
    asyncHandler(async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
        return res.status(400).json({ errors: errors.array() });
    }
    res.set('Cache-Control', 'no-store');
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
