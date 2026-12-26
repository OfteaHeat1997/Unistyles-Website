const { cents } = require('../utils/orderInventory');

const fail = (message, statusCode = 409) => { throw Object.assign(new Error(message), { statusCode }); };

function checkManualReceipt(order, payment, input) {
    const method = order.payment_method;
    if (method === 'cod') {
        if (order.fulfilment !== 'pickup' || order.status !== 'shipped' || input.status !== 'delivered' ||
            !order.handoff_code || input.code !== order.handoff_code ||
            typeof input.recipient !== 'string' || !input.recipient.trim() || input.recipient.length > 120) {
            fail('Confirm the pickup code and recipient before recording cash.');
        }
    } else if (!['bank_transfer', 'whatsapp'].includes(method) ||
        !['pending', 'awaiting_payment'].includes(order.status) || input.status !== 'confirmed') {
        fail('Only pending manual payments may be confirmed.');
    }
    const due = method === 'cod' ? 'pending_delivery' : 'pending';
    if (input.received !== true || order.payment_status !== due || payment.status !== due ||
        payment.method !== method || (input.paymentMethod != null && input.paymentMethod !== method) ||
        (payment.provider && payment.provider !== 'manual') ||
        (payment.transaction_id != null && !(method === 'bank_transfer' && payment.transaction_id === order.order_number)) ||
        payment.provider_response != null) {
        fail('The payment details changed. Refresh the order.');
    }
    const amount = cents(order.total);
    if (!amount || order.currency !== 'XCG' || payment.currency !== 'XCG' || cents(payment.amount) !== amount ||
        (input.amount != null && cents(input.amount) !== amount)) fail('The payment must match the order total in XCG.');
    let reference = null;
    // The deployed dispatch client did not collect a separate receipt reference.
    if (input.reference != null) {
        reference = typeof input.reference === 'string' ? input.reference.normalize('NFKC').trim().replace(/ +/g, ' ') : '';
        if (!/^[\p{L}\p{N} ._:#/-]{3,100}$/u.test(reference) || !/[\p{L}\p{N}]/u.test(reference)) {
            fail('Enter a receipt reference of 3 to 100 characters.', 400);
        }
    }
    return { reference, referenceKey: reference?.toUpperCase() || null, amountCents: amount, method, currency: 'XCG' };
}

// There is only one entry point, the dispatch transition. Settlement is locked and
// committed in the same transaction as the handoff, calendar and audit triggers.
async function settleDispatch(db, { id, adminId, body }, transition) {
    const client = await db.getClient();
    try {
        await client.query('BEGIN');
        const admin = await client.query('SELECT id FROM users WHERE id = $1 AND is_admin IS TRUE FOR SHARE', [adminId]);
        if (!admin.rows.length) fail('Admin access required.', 403);
        await client.query("SELECT set_config('app.actor',$1,true)", [adminId]);
        const { rows: [order] } = await client.query('SELECT * FROM orders WHERE id = $1 FOR UPDATE', [id]);
        if (!order) fail('Order not found.', 404);
        const { rows: payments } = await client.query(`
            SELECT id, method, status, amount, currency, transaction_id, provider_response,
                   to_jsonb(p)->>'provider' AS provider
            FROM payments p WHERE order_id = $1 ORDER BY id FOR UPDATE`, [id]);
        if (payments.length !== 1) fail('Exactly one matching payment record is required.');
        const payment = payments[0];
        const receipt = checkManualReceipt(order, payment, body);
        if (receipt.referenceKey) {
            await client.query("SELECT pg_advisory_xact_lock(hashtext('manual-receipt'), hashtext($1))", [receipt.referenceKey]);
            const duplicate = await client.query(`
                SELECT 1 FROM payments WHERE id <> $1 AND (
                    provider_response #>> '{manualConfirmation,referenceKey}' = $2
                    OR UPPER(TRIM(transaction_id)) = $2
                ) LIMIT 1`, [payment.id, receipt.referenceKey]);
            if (duplicate.rows.length) fail('This receipt reference is already in use.');
        }
        const result = await transition(client);
        if (result.rows.length !== 1 || result.rows[0].payment_status !== 'paid') fail('Order changed. Please refresh.');
        const saved = await client.query(`
            UPDATE payments SET status = 'paid', provider_response = $1::jsonb, updated_at = NOW()
            WHERE id = $2 AND status = $3 RETURNING id`, [
            JSON.stringify({ manualConfirmation: { ...receipt, confirmedBy: adminId, confirmedAt: new Date().toISOString() } }),
            payment.id, payment.status
        ]);
        if (saved.rows.length !== 1) fail('Payment changed. Please refresh.');
        await client.query('COMMIT');
        return result;
    } catch (error) {
        await client.query('ROLLBACK');
        throw error;
    } finally { client.release(); }
}

module.exports = { checkManualReceipt, settleDispatch };
