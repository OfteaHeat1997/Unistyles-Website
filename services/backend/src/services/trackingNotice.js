const db=require('../utils/db');
const whatsapp=require('./whatsapp');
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
        const link=(process.env.SITE_URL||process.env.FRONTEND_URL)+privateLink(order);
        if(!link.startsWith('https://')) throw Error('Secure public URL required');
        const text=(value.messages?.[kind]||defaults[kind])+' '+link;
        const a=order.shipping_address;
        const sent=whatsapp.isConfigured() && await whatsapp.sendTextMessage(a.whatsapp||a.phone,text,order.id);
        if(sent?.wamid) result='whatsapp';
        else if(process.env.SMTP_USER) {
            const to=order.guest_email || (await db.query('SELECT email FROM users WHERE id=$1',[order.user_id])).rows[0]?.email;
            if(to){
                await require('../utils/notifications').transporter.sendMail({to,from:process.env.EMAIL_FROM||process.env.SMTP_USER,
                    subject:'UniStyles · '+order.order_number,text});
                result='email';
            }
        }
    } catch { result='failed'; }
    await db.query('UPDATE shipping_notices SET result=$4 WHERE order_id=$1 AND kind=$2 AND run_id=$3',[...params,result]);
}
module.exports={defaults,notify};
