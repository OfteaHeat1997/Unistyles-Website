const { cents } = require('./orderInventory');

function discountCents(coupon, subtotal, now = new Date()) {
    if (!coupon || coupon.is_active !== true ||
        (coupon.valid_from && new Date(coupon.valid_from) > now) ||
        (coupon.valid_until && new Date(coupon.valid_until) < now) ||
        (coupon.max_uses != null && Number(coupon.times_used) >= Number(coupon.max_uses)) ||
        (coupon.min_order_amount != null && subtotal < cents(coupon.min_order_amount))) {
        throw Object.assign(new Error('Coupon no longer applies. Remove it or choose a different code.'), { statusCode: 409 });
    }
    const value = cents(coupon.discount_value);
    let discount = value;
    if (coupon.discount_type === 'percentage') {
        if (value > 10000) throw Object.assign(new Error('Invalid coupon percentage.'), { statusCode: 409 });
        discount = Math.round(subtotal * value / 10000);
        if (coupon.max_discount != null) discount = Math.min(discount, cents(coupon.max_discount));
    } else if (coupon.discount_type !== 'fixed') {
        throw Object.assign(new Error('Unsupported coupon type.'), { statusCode: 409 });
    }
    return Math.min(subtotal, discount);
}

function checkoutTotals(lines, fee, discount, expected) {
    const subtotal = lines.reduce((sum, line) => sum + cents(line.price) * line.quantity, 0);
    const deliveryFee = cents(fee);
    const total = subtotal + deliveryFee - discount;
    if (!Number.isSafeInteger(total) || subtotal > 9999999999 || total < 0 || total > 9999999999 || discount > subtotal) {
        throw Object.assign(new Error('Please review the order amount.'), { statusCode: 400 });
    }
    const amounts = { subtotal, deliveryFee, discount, total };
    if (expected && Object.keys(amounts).some(key => cents(expected[key]) !== amounts[key])) {
        throw Object.assign(new Error('The price, delivery rate or discount has changed. Please review your cart and delivery area.'), { statusCode: 409 });
    }
    return Object.fromEntries(Object.entries(amounts).map(([key, amount]) => [key, amount / 100]));
}
module.exports = { discountCents, checkoutTotals };
