// ===========================================
// NOTIFICATION UTILITIES
// With retry logic for reliable delivery
// ===========================================

const mail = require('../services/mail');
const { randomUUID } = require('node:crypto');
const whatsapp = require('../services/whatsapp');

/**
 * Retry a function with exponential backoff.
 * Used for email/WhatsApp notifications that may fail transiently.
 */
async function withRetry(fn, label, maxRetries = 3) {
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
        try {
            return await fn();
        } catch (err) {
            const delay = Math.min(1000 * Math.pow(2, attempt - 1), 5000);
            console.warn(`[${label}] Attempt ${attempt}/${maxRetries} failed: ${err.message}`);
            if (attempt === maxRetries) {
                console.error(`[${label}] All ${maxRetries} attempts failed. Giving up.`);
                throw err;
            }
            await new Promise(resolve => setTimeout(resolve, delay));
        }
    }
}

/**
 * Send order confirmation email
 */
function lineLabel(item) {
    return [item.productName || item.product_name, item.productSku || item.product_sku, item.size, item.color]
        .filter(Boolean).join(' · ');
}

function escapeHtml(text) {
    return String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

async function sendOrderConfirmation(order, items) {
    if (!await mail.available()) return;
    const email = order.user_id ? null : order.guest_email;

    if (!email && !order.user_id) {
        console.log('No email address for order confirmation');
        return;
    }

    // Get user email if logged in
    let toEmail = email;
    if (order.user_id && !toEmail) {
        const db = require('./db');
        const result = await db.query('SELECT email FROM users WHERE id = $1', [order.user_id]);
        toEmail = result.rows[0]?.email;
    }

    if (!toEmail) return;
    const address = typeof order.shipping_address === 'string' ? JSON.parse(order.shipping_address) : order.shipping_address;
    const tracking = mail.publicOrigin() + require('../middleware/orderAccess').privateLink(order);
    const pickup = order.fulfilment === 'pickup';
    const method = pickup ? 'Pickup' : 'Delivery';
    const instructions = pickup
        ? 'Wait for confirmation that your order is ready before coming to the store.'
        : 'Check your order for the latest delivery arrangements.';
    const destination = [address?.street, pickup ? null : address?.area, address?.city]
        .filter(Boolean).join(', ');

    const itemsList = items.map(item =>
        `- ${lineLabel(item)} x${item.quantity} - XCG ${(item.price * item.quantity).toFixed(2)}`
    ).join('\n');

    const mailOptions = {
        channel: 'orders',
        attemptId: randomUUID(),
        to: toEmail,
        subject: `Order Received - ${order.order_number}`,
        text: `
Thank you for your order!

Order Number: ${order.order_number}
Status: ${order.status}
View order: ${tracking}
Payment Method: ${order.payment_method}
Payment status: ${order.payment_status}

Items:
${itemsList}

Subtotal: XCG ${parseFloat(order.subtotal).toFixed(2)}
${method}: XCG ${parseFloat(order.delivery_fee).toFixed(2)}
Discount: XCG ${Number(order.discount || 0).toFixed(2)}
Total: XCG ${parseFloat(order.total).toFixed(2)}

${method}: ${destination}
${instructions}

${order.delivery_date ? `${method} date: ${order.delivery_date}` : ''}
${order.delivery_time_slot ? `Time Slot: ${order.delivery_time_slot}` : ''}

If you have any questions, contact us via WhatsApp: ${WHATSAPP_NUMBER}

Thank you for shopping with Unistyles!
        `,
        html: `
<!DOCTYPE html>
<html>
<head>
    <style>
        body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
        .header { background: #1A1A1A; color: #C5A55A; padding: 20px; text-align: center; }
        .content { padding: 30px; }
        .order-box { background: #f5f5f5; padding: 20px; border-radius: 8px; margin: 20px 0; }
        .total { font-size: 24px; font-weight: bold; color: #1A1A1A; }
        .whatsapp { background: #25D366; color: white; padding: 12px 24px; border-radius: 8px; text-decoration: none; display: inline-block; margin-top: 20px; }
    </style>
</head>
<body>
    <div class="header">
        <h1>UNISTYLES</h1>
        <p>Order received</p>
    </div>
    <div class="content">
        <h2>Thank you for your order!</h2>
        <div class="order-box">
            <p><strong>Order Number:</strong> ${order.order_number}</p>
            <p><a href="${tracking}">View your order and payment</a></p>
            <p><strong>${method}</strong> · ${escapeHtml(destination)}</p>
            <p>${instructions}</p>
            <p><strong>Payment Method:</strong> ${order.payment_method}</p>
            <p><strong>Payment status:</strong> ${order.payment_status}</p>
            <hr>
            <p><strong>Items:</strong></p>
            ${items.map(item => `
                <p>- ${escapeHtml(lineLabel(item))} x${item.quantity} - XCG ${(item.price * item.quantity).toFixed(2)}</p>
            `).join('')}
            <hr>
            <p>Subtotal: XCG ${parseFloat(order.subtotal).toFixed(2)}</p>
            <p>${method}: XCG ${parseFloat(order.delivery_fee).toFixed(2)}</p>
            <p>Discount: XCG ${Number(order.discount || 0).toFixed(2)}</p>
            <p class="total">Total: XCG ${parseFloat(order.total).toFixed(2)}</p>
        </div>
        <a href="https://wa.me/${WHATSAPP_NUMBER.replace('+', '')}" class="whatsapp">Contact us on WhatsApp</a>
    </div>
</body>
</html>
        `
    };

    try {
        await withRetry(
            () => mail.send(mailOptions),
            'Order confirmation email'
        );
        console.log('Order confirmation accepted by SMTP');
    } catch (error) {
        console.error('Order confirmation email failed after retries.');
    }
}

/**
 * Send password reset email
 */
async function sendPasswordResetEmail(user, resetUrl) {
    const mailOptions = {
        channel: 'accounts',
        attemptId: randomUUID(),
        to: user.email,
        subject: 'Reset Your Password - Unistyles',
        text: 'Reset your password within 15 minutes: ' + resetUrl + '\nIf you did not request this, ignore this email.',
        html: `
<div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
    <div style="background: #1A1A1A; color: #C5A55A; padding: 20px; text-align: center;">
        <h1>UNISTYLES</h1>
    </div>
    <div style="padding: 30px;">
        <h2>Password Reset</h2>
        <p>Hi ${escapeHtml(user.first_name || '')},</p>
        <p>We received a request to reset your password. Click the button below to set a new password:</p>
        <p style="text-align: center; margin: 30px 0;">
            <a href="${resetUrl}" style="background: #C5A55A; color: #1A1A1A; padding: 14px 30px; border-radius: 8px; text-decoration: none; font-weight: bold; display: inline-block;">Reset Password</a>
        </p>
        <p style="color: #666; font-size: 13px;">This link expires in 15 minutes. If you didn't request this, you can ignore this email.</p>
    </div>
</div>`
    };

    await withRetry(
        () => mail.send(mailOptions),
        'Password reset email'
    );
}

/**
 * Send email verification link
 */
async function sendVerificationEmail(user, verifyUrl) {
    const mailOptions = {
        channel: 'accounts',
        attemptId: randomUUID(),
        to: user.email,
        subject: 'Verify Your Email - Unistyles',
        text: 'Verify your email within 7 days: ' + verifyUrl,
        html: `
<div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
    <div style="background: #1A1A1A; color: #C5A55A; padding: 20px; text-align: center;">
        <h1>UNISTYLES</h1>
    </div>
    <div style="padding: 30px;">
        <h2>Welcome to Unistyles!</h2>
        <p>Hi ${escapeHtml(user.first_name || '')},</p>
        <p>Please verify your email address by clicking the button below:</p>
        <p style="text-align: center; margin: 30px 0;">
            <a href="${verifyUrl}" style="background: #C5A55A; color: #1A1A1A; padding: 14px 30px; border-radius: 8px; text-decoration: none; font-weight: bold; display: inline-block;">Verify Email</a>
        </p>
        <p style="color: #666; font-size: 13px;">This link expires in 7 days.</p>
    </div>
</div>`
    };

    await withRetry(
        () => mail.send(mailOptions),
        'Verification email'
    );
}

// WhatsApp Business number
const WHATSAPP_NUMBER = process.env.WHATSAPP_NUMBER || '+59996736285';

/**
 * Send WhatsApp notification for a new order
 * If Cloud API is configured: sends to both store owner AND customer
 * If not: falls back to wa.me link generation (no breaking change)
 */
async function sendWhatsAppNotification(order, items) {
    const itemsList = items.map(item =>
        `• ${lineLabel(item)} x${item.quantity} - XCG ${(item.price * item.quantity).toFixed(2)}`
    ).join('\n');

    const shippingAddress = typeof order.shipping_address === 'string'
        ? JSON.parse(order.shipping_address)
        : order.shipping_address;

    const origin = mail.publicOrigin();
    const trackingLink = origin ? origin + require('../middleware/orderAccess').privateLink(order) : '';
    // Owner notification message
    const ownerMessage = `🛒 *NUEVO PEDIDO*

📋 *Order:* ${order.order_number}
💳 *Pago:* ${order.payment_method}
💰 *Total:* XCG ${parseFloat(order.total).toFixed(2)}

*Productos:*
${itemsList}

👤 *Cliente:* ${order.guest_name || shippingAddress.name || 'Registered User'}
📞 *Teléfono:* ${order.guest_phone || shippingAddress.phone || 'Check account'}

📍 *${order.fulfilment === 'pickup' ? 'Recogida en tienda' : 'Entregar en'}:*
${shippingAddress.street}
${shippingAddress.area || ''}
${shippingAddress.city}
${order.delivery_date ? `\n📅 Fecha: ${order.delivery_date}` : ''}${order.delivery_time_slot ? `\n🕐 Horario: ${order.delivery_time_slot}` : ''}${order.notes ? `\n📝 Notas: ${order.notes}` : ''}`.trim();

    // Log the notification for server records
    console.log(`[WhatsApp] New order notification for ${order.order_number}`);

    // If Cloud API is configured, send programmatically
    if (whatsapp.isConfigured()) {
        console.log('[WhatsApp] Sending via Cloud API...');

        // Send to store owner (free-form is fine for internal messages)
        await whatsapp.sendTextMessage(WHATSAPP_NUMBER, ownerMessage);

        // Send confirmation to customer using template message (higher delivery rate)
        const customerPhone = shippingAddress?.whatsapp || order.guest_phone || shippingAddress.phone;
        if (customerPhone) {
            if (order.fulfilment === 'pickup') {
                await whatsapp.sendTextMessage(customerPhone,'Unistyles · Pickup · '+order.order_number+' · '+trackingLink);
                return {sent:true};
            }
            // Try template first, fall back to free-form
            const templateSent = await whatsapp.sendTemplateMessage(customerPhone, 'order_confirmation', [
                {
                    type: 'body',
                    parameters: [
                        { type: 'text', text: order.order_number },
                        { type: 'text', text: `XCG ${parseFloat(order.total).toFixed(2)}` },
                        { type: 'text', text: `${shippingAddress.street}, ${shippingAddress.city}` }
                    ]
                }
            ]);

            // Fallback to free-form if template not approved yet
            if (!templateSent) {
                const customerMessage = `✅ *Unistyles Curacao*\n\nNos a risibí bo order *#${order.order_number}*.\n\n📦 *Produktonan:*\n${itemsList}\n\n💰 *Total:* XCG ${parseFloat(order.total).toFixed(2)}\n📍 *Entrega na:* ${shippingAddress.street}, ${shippingAddress.city}\n\nDanki pa bo kompra! Nos lo kontaktabo pronto pa konfirmá entrega. 🙏`;
                await whatsapp.sendTextMessage(customerPhone, customerMessage);
            }
            if (trackingLink && !order.user_id) {
                await whatsapp.sendTextMessage(customerPhone,trackingLink);
            }
        }

        return { message: ownerMessage, sent: true };
    }

    // Fallback: generate wa.me link (original behavior)
    console.log(`[WhatsApp] API not configured, falling back to wa.me link`);
    console.log(`[WhatsApp] Business number: ${WHATSAPP_NUMBER}`);

    const encodedMessage = encodeURIComponent(ownerMessage);
    const whatsappLink = `https://wa.me/${WHATSAPP_NUMBER.replace('+', '')}?text=${encodedMessage}`;


    return { message: ownerMessage, whatsappLink };
}

/**
 * Send order status update to customer via WhatsApp
 */
async function sendOrderStatusUpdate(order, newStatus) {
    if (!whatsapp.isConfigured()) {
        console.log('[WhatsApp] API not configured, skipping status update notification');
        return null;
    }

    const shippingAddress = typeof order.shipping_address === 'string'
        ? JSON.parse(order.shipping_address)
        : order.shipping_address;

    const customerPhone = shippingAddress?.whatsapp || order.guest_phone || shippingAddress?.phone;
    if (!customerPhone) {
        console.log('[WhatsApp] No customer phone for status update');
        return null;
    }

    if (order.fulfilment==='pickup') {
        const label = {shipped:'Ready for pickup',delivered:'Collected',scheduled:'Pickup scheduled'}[newStatus] || newStatus;
        return whatsapp.sendTextMessage(customerPhone,'Unistyles · '+order.order_number+' · '+label+' · '+shippingAddress.street+' '+(order.delivery_time_slot||''));
    }
    if (newStatus === 'scheduled') {
        return whatsapp.sendTextMessage(customerPhone,
            'Unistyles · ' + order.order_number + ' · Delivery in Curaçao: ' +
            order.delivery_date + ' · ' + order.delivery_time_slot + '. Please confirm availability.');
    }

    // Try template messages first for status updates (higher delivery rate)
    const templateMap = {
        confirmed: 'order_confirmed',
        processing: 'order_processing',
        shipped: 'order_shipped',
        delivered: 'order_delivered',
        cancelled: 'order_cancelled'
    };

    const templateName = templateMap[newStatus];
    if (!templateName) return null;

    // Try template first
    const templateSent = await whatsapp.sendTemplateMessage(customerPhone, templateName, [
        {
            type: 'body',
            parameters: [
                { type: 'text', text: order.order_number }
            ]
        }
    ]);

    // Fallback to free-form if template not approved
    if (!templateSent) {
        const statusMessages = {
            confirmed: `✅ *Unistyles Curacao*\n\nBo order *#${order.order_number}* a wordo konfirmá! Nos ta preparando bo pakete. 📦`,
            processing: `📦 *Unistyles Curacao*\n\nBo order *#${order.order_number}* ta wordo preparé. Nos lo avisabo ora e ta kla pa entrega!`,
            shipped: `🚚 *Unistyles Curacao*\n\nBo order *#${order.order_number}* ta kaminda! Nos ta bin entregá pronto.`,
            delivered: `🎉 *Unistyles Curacao*\n\nBo order *#${order.order_number}* a wordo entregá! Danki pa bo kompra. Nos ta spera bo ta disfrutá! 💛`,
            cancelled: `❌ *Unistyles Curacao*\n\nBo order *#${order.order_number}* a wordo kanselá. Si bo tin pregunta, kontaktanos via WhatsApp.`
        };

        const message = statusMessages[newStatus];
        if (message) return await whatsapp.sendTextMessage(customerPhone, message);
    }

    return templateSent;
}

/**
 * Send welcome message to new customer
 */
async function sendWelcomeMessage(phone) {
    if (!whatsapp.isConfigured()) return null;

    return await whatsapp.sendInteractiveMessage(phone, {
        type: 'button',
        body: {
            text: '🌟 *Bon bini na Unistyles Curacao!*\n\nDanki pa kontaktanos. Kon nos por yudabo?'
        },
        action: {
            buttons: [
                { type: 'reply', reply: { id: 'btn_catalog', title: '📋 Katalogo' } },
                { type: 'reply', reply: { id: 'btn_order_status', title: '📦 Status di order' } },
                { type: 'reply', reply: { id: 'btn_help', title: '💬 Yudansa' } }
            ]
        }
    });
}

/**
 * Get WhatsApp link for customer contact
 */
function getWhatsAppLink(customMessage) {
    const number = WHATSAPP_NUMBER.replace('+', '');
    const message = customMessage || 'Hola! Me interesa conocer más sobre sus productos.';
    return `https://wa.me/${number}?text=${encodeURIComponent(message)}`;
}

module.exports = {
    sendOrderConfirmation,
    sendWhatsAppNotification,
    sendOrderStatusUpdate,
    sendWelcomeMessage,
    sendPasswordResetEmail,
    sendVerificationEmail,
    getWhatsAppLink,
    WHATSAPP_NUMBER
};
