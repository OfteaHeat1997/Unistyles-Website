function providerTransition(status) {
    if (status === 'success') return 'paid';
    if (['expired', 'cancelled'].includes(status)) return 'failed';
    return null; // A rejected attempt can be retried on the same live transaction.
}

function paymentLink(payBase, transactionId, candidate) {
    const fallback = payBase + '/p/' + encodeURIComponent(transactionId);
    try {
        const url = new URL(candidate);
        if (url.origin === payBase && !url.username && !url.password) return url.href;
    } catch { /* Missing or unusable provider URL. */ }
    return fallback;
}

module.exports = { providerTransition, paymentLink };
