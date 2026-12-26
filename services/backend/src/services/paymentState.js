function canStartPayment(order) {
    return ['pending', 'confirmed', 'awaiting_payment'].includes(order.status) &&
        ['pending', 'pending_delivery', 'failed', 'expired'].includes(order.payment_status);
}

function providerTransition(status) {
    if (status === 'success') return 'paid';
    if (['expired', 'cancelled'].includes(status)) return 'failed';
    return null; // A rejected attempt can be retried on the same live transaction.
}

function paymentView(order, payment, payBase) {
    const provider = payment.provider_response || {};
    const active = canStartPayment(order) && payment.transaction_id && !['cancelled', 'expired'].includes(provider.status) &&
        !['paid', 'cancelled', 'refunded'].includes(payment.status);
    let paymentUrl = null;
    if (active) {
        const fallback = payBase + '/p/' + encodeURIComponent(payment.transaction_id);
        try {
            const url = new URL(provider.paymentUrl || fallback);
            paymentUrl = url.origin === payBase ? url.href : fallback;
        } catch { paymentUrl = fallback; }
    }
    return {
        orderNumber: order.order_number, orderStatus: order.status, paymentStatus: order.payment_status,
        sentooStatus: provider.status || null, paymentUrl,
        amount: Number(order.total), currency: order.currency,
        canRetry: canStartPayment(order) && !active && !['paid', 'cancelled', 'refunded'].includes(payment.status)
    };
}

module.exports = { canStartPayment, providerTransition, paymentView };
