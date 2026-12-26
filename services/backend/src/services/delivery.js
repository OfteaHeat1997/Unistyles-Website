const { cents } = require('../utils/orderInventory');

const unavailable = () => Object.assign(new Error('Delivery rates are unavailable. Please contact the store.'), { statusCode: 503 });

async function getFreeShippingThreshold(client) {
    const { rows } = await client.query("SELECT value FROM settings WHERE key='free_delivery_threshold'");
    try { return cents(rows[0]?.value) / 100; } catch { throw unavailable(); }
}

// Charge delivery on the subtotal after discount. A GPS pin with no unique matching
// polygon requires confirmation. Only an explicit pickup has no delivery charge.
function deliveryCost(zone, netAmount, threshold) {
    if (!zone) return { fee: null, requiresConfirmation: true, qualifiesForFreeShipping: false };
    let baseFee;
    try { baseFee = cents(zone.fee) / 100; } catch { throw unavailable(); }
    const qualifiesForFreeShipping = zone.free_enabled === true && cents(netAmount) >= cents(threshold);
    return { baseFee, fee: qualifiesForFreeShipping ? 0 : baseFee, qualifiesForFreeShipping };
}

module.exports = { getFreeShippingThreshold, deliveryCost };
