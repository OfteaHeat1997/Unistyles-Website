const jwt = require('jsonwebtoken');
const { optionalAuth } = require('./auth');
const { asyncHandler } = require('./errorHandler');
const db = require('../utils/db');

// Scope guest access to one order and keep it out of URLs and JS storage.
const secret = 'guest-order:' + process.env.JWT_SECRET;
function viewPath(order){
    return '/track-order?order='+order.order_number+'#receipt='+jwt.sign({view:order.id},secret,{expiresIn:'7d'});
}
function privateLink(order) {
    const path = '/track-order?order=' + order.order_number;
    if (order.user_id) return viewPath(order);
    return path + '#receipt=' + jwt.sign({ order:order.id },secret,{expiresIn:'30d'});
}

function issueGuestCookie(res, order) {
    if (order.user_id) return;
    res.cookie('receipt_' + order.id, jwt.sign({ order: order.id }, secret, { expiresIn: '30d' }), {
        httpOnly: true, secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax', path: '/api', maxAge: 30 * 86400000
    });
}

function viewLink(req,res,order){
    const prefix='view_'+order.id+'=';
    const token=req.get('X-Receipt') || (req.headers.cookie||'').split(/;\s*/).find(c=>c.startsWith(prefix))?.slice(prefix.length);
    try {
        if(!token || jwt.verify(token,secret).view!==order.id) return false;
        if(req.get('X-Receipt')) res.cookie('view_'+order.id,token,{httpOnly:true,secure:process.env.NODE_ENV==='production',
            path:'/api/orders/track',sameSite:'lax',maxAge:7*86400000});
        return true;
    } catch {return false;}
}
function ownsOrder(req, order) {
    if (order.user_id) return req.user?.id === order.user_id;
    const prefix = 'receipt_' + order.id + '=';
    const cookie = (req.headers.cookie || '').split(/;\s*/).find(c => c.startsWith(prefix));
    try {
        const token = req.get('X-Receipt') || cookie?.slice(prefix.length);
        return !!token && jwt.verify(token, secret).order === order.id;
    } catch { return false; }
}

const paymentAccess = [optionalAuth, asyncHandler(async (req, res, next) => {
    const id = req.params.orderId || req.body.orderId;
    if (typeof id !== 'string' || !/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id))
        return res.status(400).json({ error: 'Invalid order' });
    const { rows } = await db.query('SELECT id,user_id,status,payment_status FROM orders WHERE id=$1', [id]);
    if (!rows[0] || !ownsOrder(req, rows[0])) return res.status(403).json({ error: 'Order access required' });
    if (req.method === 'POST' && (rows[0].payment_status === 'paid' || !['pending','awaiting_payment'].includes(rows[0].status)))
        return res.status(409).json({ error: 'This order cannot start a payment' });
    next();
})];

module.exports = { viewPath, viewLink, privateLink, issueGuestCookie, ownsOrder, paymentAccess };
