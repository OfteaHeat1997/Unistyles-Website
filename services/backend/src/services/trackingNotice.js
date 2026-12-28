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

async function notify(order,kind){
    if(process.env.DELIVERY_MESSAGES!=='true' || !defaults[kind]) return;
    const {rows:[{value}]}=await db.query("SELECT value FROM settings WHERE key='tracking'");
    if(!value.auto) return;
    const params=[order.id,kind,order.run_id||0];
    const saved=await db.query('INSERT INTO shipping_notices(order_id,kind,run_id) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',params);
    if(!saved.rowCount) return;
    let result='failed';
    try {
        const origin = mail.publicOrigin();
        if (!origin?.startsWith('https://')) throw Error('Secure public URL required');
        const text = (value.messages?.[kind] || defaults[kind]) + ' ' + origin + privateLink(order);
        const a = order.shipping_address;
        let sent;
        if (whatsapp.isConfigured() && (a?.whatsapp || a?.phone)) {
            try { sent = await whatsapp.sendTextMessage(a.whatsapp || a.phone, text, order.id); }
            catch { /* Continue with the same verified email channel as order confirmations. */ }
        }
        if (sent?.wamid) result = 'whatsapp';
        else if (await mail.available()) {
            const to = order.user_id
                ? (await db.query('SELECT email FROM users WHERE id=$1', [order.user_id])).rows[0]?.email
                : order.guest_email;
            if (to) {
                await mail.send({ to, subject: 'UniStyles · ' + order.order_number, text });
                result = 'email';
            }
        }
    } catch { result='failed'; }
    await db.query('UPDATE shipping_notices SET result=$4 WHERE order_id=$1 AND kind=$2 AND run_id=$3',[...params,result]);
}
module.exports={defaults,notify};
