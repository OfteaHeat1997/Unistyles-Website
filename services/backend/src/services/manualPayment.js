const { cents } = require('../utils/orderInventory');

const METHODS = ['bank_transfer', 'whatsapp', 'cod'];
const FULFILMENT = ['confirmed', 'processing', 'shipped', 'delivered'];
const fail = (message, statusCode = 409) => { throw Object.assign(new Error(message), { statusCode }); };

function validateRequest(id, body) {
    if (!/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id)) fail('Invalid order ID.', 400);
    if (!body || typeof body !== 'object' || Array.isArray(body) ||
        Object.keys(body).some(key => !['reference', 'amount', 'paymentMethod'].includes(key)) ||
        !METHODS.includes(body.paymentMethod)) fail('Select a manual payment method.', 400);
    const reference = typeof body.reference === 'string' ? body.reference.normalize('NFKC').trim().replace(/ +/g, ' ') : '';
    if (!/^[\p{L}\p{N} ._:#/-]{3,100}$/u.test(reference) || !/[\p{L}\p{N}]/u.test(reference)) {
        fail('Enter a receipt reference of 3 to 100 characters.', 400);
    }
    let amount;
    try { amount = cents(body.amount); } catch { fail('Enter a valid XCG amount with up to two decimals.', 400); }
    if (amount <= 0) fail('A positive payment amount is required.', 400);
    return { reference, referenceKey: reference.toUpperCase(), amount, method: body.paymentMethod };
}

function checkPayment(order, payment, input) {
    if (order.payment_method !== input.method || payment.method !== input.method ||
        (payment.provider && payment.provider !== 'manual') ||
        (payment.transaction_id != null && !(input.method === 'bank_transfer' && payment.transaction_id === order.order_number))) {
        fail('The payment method does not match this manual order.');
    }
    if (order.currency !== 'XCG' || payment.currency !== 'XCG' ||
        cents(order.total) !== input.amount || cents(payment.amount) !== input.amount) {
        fail('The amount must match both the order total and payment in XCG.');
    }
    const existing = payment.provider_response?.manualConfirmation;
    if (order.payment_status === 'paid' && payment.status === 'paid' && FULFILMENT.includes(order.status) &&
        existing?.referenceKey === input.referenceKey && existing.amountCents === input.amount && existing.method === input.method) {
        return true;
    }
    const cod = input.method === 'cod';
    const orderStates = cod ? ['pending', ...FULFILMENT] : ['pending', 'awaiting_payment'];
    const paymentStates = cod ? ['pending', 'pending_delivery'] : ['pending'];
    if (!orderStates.includes(order.status) || !paymentStates.includes(order.payment_status) ||
        order.payment_status !== payment.status || (payment.provider_response != null &&
            (typeof payment.provider_response !== 'object' || Array.isArray(payment.provider_response) || Object.keys(payment.provider_response).length))) {
        fail('This order cannot be marked paid. Refresh and check its payment history.');
    }
    return false;
}

// Record an offline receipt only. Never invoke a processor or change a prior transaction ID.
// Both commerce schemas include payments.provider_response JSONB, orders and payments status.
async function confirmManualPayment(db, { id, adminId, body }) {
    const input = validateRequest(id, body);
    const client = await db.getClient();
    try {
        await client.query('BEGIN');
        const admin = await client.query('SELECT id FROM users WHERE id = $1 AND is_admin IS TRUE FOR SHARE', [adminId]);
        if (!admin.rows.length) fail('Admin access required.', 403);
        // Same lock order as cancellation and Sentoo settlement.
        const { rows: [order] } = await client.query(`
            SELECT id, order_number, status, payment_status, payment_method, total, currency
            FROM orders WHERE id = $1 FOR UPDATE`, [id]);
        if (!order) fail('Order not found.', 404);
        const { rows: payments } = await client.query(`
            SELECT id, method, status, amount, currency, transaction_id, provider_response,
                   to_jsonb(p)->>'provider' AS provider
            FROM payments p WHERE order_id = $1 ORDER BY id FOR UPDATE`, [id]);
        if (payments.length !== 1) fail('Exactly one matching payment record is required.');
        const payment = payments[0];
        const alreadyConfirmed = checkPayment(order, payment, input);
        if (!alreadyConfirmed) {
            // Serialize receipt reuse across different orders, also on the original schema
            // which does not have a unique index for external references.
            await client.query("SELECT pg_advisory_xact_lock(hashtext('manual-receipt'), hashtext($1))", [input.referenceKey]);
            const duplicate = await client.query(`
                SELECT 1 FROM payments WHERE id <> $1 AND (
                    provider_response #>> '{manualConfirmation,referenceKey}' = $2
                    OR UPPER(TRIM(transaction_id)) = $2
                ) LIMIT 1`, [payment.id, input.referenceKey]);
            if (duplicate.rows.length) fail('This receipt reference is already in use.');
            const receipt = {
                reference: input.reference, referenceKey: input.referenceKey, amountCents: input.amount,
                method: input.method, currency: 'XCG', confirmedBy: adminId, confirmedAt: new Date().toISOString()
            };
            const saved = await client.query(`
                UPDATE payments SET status = 'paid', provider_response = $1::jsonb, updated_at = NOW()
                WHERE id = $2 AND status = $3 RETURNING id`,
            [JSON.stringify({ manualConfirmation: receipt }), payment.id, payment.status]);
            if (saved.rows.length !== 1) fail('Payment changed. Please refresh.');
            const next = ['pending', 'awaiting_payment'].includes(order.status) ? 'confirmed' : order.status;
            const updated = await client.query(`
                UPDATE orders SET payment_status = 'paid', status = $1, updated_at = NOW()
                WHERE id = $2 AND payment_status = $3 RETURNING status, payment_status`,
            [next, order.id, order.payment_status]);
            if (updated.rows.length !== 1) fail('Order changed. Please refresh.');
            Object.assign(order, updated.rows[0]);
        }
        await client.query('COMMIT');
        return { order, alreadyConfirmed };
    } catch (error) {
        await client.query('ROLLBACK');
        throw error;
    } finally { client.release(); }
}

module.exports = { confirmManualPayment };
