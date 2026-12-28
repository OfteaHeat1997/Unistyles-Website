const db=require('../utils/db');
const whatsapp=require('./whatsapp');
const mail=require('./mail');
const {privateLink}=require('../middleware/orderAccess');

const defaults={
    confirmed:'¡Gracias por tu compra en UniStyles! Consulta tu pedido aquí.',
    prepared:'¡Tu pedido está listo! Estamos organizando tu entrega.',
    shipped:'¡Tu pedido está en camino! Consulta el seguimiento de tu entrega aquí.',
    nearby:'¡Estamos cerca! Por favor, permanece pendiente para recibir tu pedido.',
    delivered:'¡Tu pedido ha sido entregado! Gracias por confiar en UniStyles Curaçao.',
    pickup:'Ya puedes recoger tu pedido. Revisa la hora y dirección antes de salir.',
    scheduled:'Confirmamos tu horario. Puedes consultarlo aquí.',
    incident:'No pudimos completar la entrega. Contáctanos para coordinarla.',
    rescheduled:'Hay un cambio en el horario de tu pedido. Consulta los detalles aquí.'
};

// Payment is a settled order event, not an editable route status. Never
// announce a successful payment based solely on a change of packing stage.
function noticeText(order,kind,messages) {
    if (kind==='paid') {
        if (order.payment_status!=='paid' || order.status==='cancelled') return;
        const total=Number(order.total);
        if (!Number.isFinite(total) || total < 0 || order.total == null || order.currency!=='XCG') return;
        return 'Recibimos tu pago de XCG ' + total.toFixed(2) + '. Puedes consultar el pedido aquí.';
    }
    if (kind==='processing') return 'Estamos preparando tu pedido. Puedes consultar el estado aquí.';
    if (order.fulfilment==='pickup' && kind==='delivered') return 'Recogiste tu pedido. Gracias por comprar en UniStyles Curaçao.';
    if (!Object.hasOwn(defaults,kind)) return;
    return messages?.[kind] || defaults[kind];
}

async function notify(order,kind){
    if(process.env.DELIVERY_MESSAGES!=='true' || !kind) return;
    const {rows:[settings]}=await db.query("SELECT value FROM settings WHERE key='tracking'");
    if(settings?.value?.auto!==true) return;
    const message = noticeText(order,kind,settings.value.messages);
    if (!message) return;
    // Rescheduling a paid order must not generate a second payment receipt.
    const params=[order.id,kind,kind==='paid'?0:order.run_id||0];
    const saved=await db.query('INSERT INTO shipping_notices(order_id,kind,run_id) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',params);
    if(!saved.rowCount) return;
    let result='failed';
    try {
        const origin = mail.publicOrigin();
        if (!origin?.startsWith('https://')) throw Error('Secure public URL required');
        const text = message + ' ' + origin + privateLink(order);
        const a = typeof order.shipping_address==='string' ? JSON.parse(order.shipping_address) : order.shipping_address;
        const commerce = kind==='paid' || kind==='confirmed';
        const email = async () => {
            if (!await mail.available()) return;
            const to = order.user_id
                ? (await db.query('SELECT email FROM users WHERE id=$1', [order.user_id])).rows[0]?.email
                : order.guest_email;
            if (to) {
                const title = kind==='paid' ? 'Payment received' : commerce ? 'Order confirmed'
                    : order.fulfilment==='pickup' ? 'Pickup update' : 'Delivery update';
                await mail.send({ channel: commerce ? 'orders' : 'delivery', to,
                    subject: 'UniStyles · ' + title + ' · ' + order.order_number, text });
                return 'email';
            }
        };
        const chat = async () => {
            const phone = a?.whatsapp || a?.phone;
            if (whatsapp.isConfigured() && phone && (await whatsapp.sendTextMessage(phone,text,order.id))?.wamid)
                return 'whatsapp';
        };
        // Use one accepted channel. Payment receipts prefer the order inbox.
        for (const send of kind==='paid' ? [email,chat] : [chat,email]) {
            const accepted = await send().catch(()=>null);
            if (accepted) { result=accepted; break; }
        }
    } catch { result='failed'; }
    await db.query('UPDATE shipping_notices SET result=$4 WHERE order_id=$1 AND kind=$2 AND run_id=$3',[...params,result]);
}
module.exports={defaults,notify};
