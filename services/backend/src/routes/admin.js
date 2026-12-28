// ===========================================
// ADMIN ROUTES
// ===========================================

const express = require('express');
const router = express.Router();
const { asyncHandler } = require('../middleware/errorHandler');
const { authenticate, adminOnly: requireAdmin } = require('../middleware/auth');
const db = require('../utils/db');
const { settleDispatch } = require('../services/manualPayment');

// Admin authorization is re-checked against users.is_admin by adminOnly.
function pagination(query) {
    const page = Number(query.page ?? 1);
    const limit = Number(query.limit ?? 20);
    const offset = (page - 1) * limit;
    if (!Number.isSafeInteger(page) || page < 1 || !Number.isInteger(limit) ||
        limit < 1 || limit > 100 || !Number.isSafeInteger(offset)) return null;
    return { page, limit, offset };
}

// ===========================================
// GET /api/admin/users
// List all users (admin only)
// ===========================================
router.get('/users', authenticate, requireAdmin, asyncHandler(async (req, res) => {
    const paging = pagination(req.query);
    const { search = '' } = req.query;
    if (!paging || typeof search !== 'string') return res.status(400).json({ error: 'Invalid list options' });
    const { page, limit, offset } = paging;

    let query = `
        SELECT id, email, first_name, last_name, phone, is_admin, created_at, updated_at
        FROM users
    `;
    let countQuery = 'SELECT COUNT(*) as count FROM users';
    let params = [];
    let countParams = [];

    if (search) {
        query += ` WHERE email ILIKE $1 OR first_name ILIKE $1 OR last_name ILIKE $1`;
        countQuery += ` WHERE email ILIKE $1 OR first_name ILIKE $1 OR last_name ILIKE $1`;
        params.push(`%${search}%`);
        countParams.push(`%${search}%`);
    }

    query += ` ORDER BY created_at DESC, id DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`;
    params.push(limit, offset);

    const [users, countResult] = await Promise.all([
        db.query(query, params),
        db.query(countQuery, countParams)
    ]);

    res.json({
        users: users.rows,
        total: parseInt(countResult.rows[0].count),
        page: parseInt(page),
        limit: parseInt(limit),
        totalPages: Math.ceil(countResult.rows[0].count / limit)
    });
}));

// ===========================================
// GET /api/admin/users/:id
// Get single user details (admin only)
// ===========================================
router.get('/users/:id', authenticate, requireAdmin, asyncHandler(async (req, res) => {
    const { id } = req.params;

    const result = await db.query(
        `SELECT id, email, first_name, last_name, phone, is_admin, created_at, updated_at
         FROM users WHERE id = $1`,
        [id]
    );

    if (result.rows.length === 0) {
        return res.status(404).json({ error: 'User not found' });
    }

    // Get user's orders
    const orders = await db.query(
        `SELECT id, order_number, status, total, created_at
         FROM orders WHERE user_id = $1 ORDER BY created_at DESC LIMIT 10`,
        [id]
    );

    res.json({
        user: result.rows[0],
        orders: orders.rows
    });
}));

// ===========================================
// PUT /api/admin/users/:id
// Update user (admin only)
// ===========================================
router.put('/users/:id', authenticate, requireAdmin, asyncHandler(async (req, res) => {
    const { id } = req.params;
    const { firstName, lastName, phone, isAdmin, role } = req.body;
    if (role !== undefined || (isAdmin !== undefined && typeof isAdmin !== 'boolean')) {
        return res.status(400).json({ error: 'Use a boolean isAdmin value for role changes.' });
    }
    if (isAdmin !== undefined && String(id).toLowerCase() === String(req.user.id).toLowerCase()) {
        return res.status(409).json({ error: 'You cannot change your own admin role.' });
    }

    const result = await db.query(
        `UPDATE users
         SET first_name = COALESCE($1, first_name),
             last_name = COALESCE($2, last_name),
             phone = COALESCE($3, phone),
             is_admin = COALESCE($4, is_admin),
             updated_at = NOW()
         WHERE id = $5
         RETURNING id, email, first_name, last_name, phone, is_admin, updated_at`,
        [firstName, lastName, phone, isAdmin, id]
    );

    if (result.rows.length === 0) {
        return res.status(404).json({ error: 'User not found' });
    }

    res.json({ user: result.rows[0], message: 'User updated successfully' });
}));

// ===========================================
// DELETE /api/admin/users/:id
// Delete user (admin only)
// ===========================================
router.delete('/users/:id', authenticate, requireAdmin, asyncHandler(async (req, res) => {
    const { id } = req.params;

    // Don't allow deleting yourself
    if (id === req.user.id) {
        return res.status(400).json({ error: 'Cannot delete your own account' });
    }

    const result = await db.query(
        'DELETE FROM users WHERE id = $1 RETURNING id',
        [id]
    );

    if (result.rows.length === 0) {
        return res.status(404).json({ error: 'User not found' });
    }

    res.json({ message: 'User deleted successfully' });
}));

// ===========================================
// GET /api/admin/orders
// List all orders (admin only)
// ===========================================
const staff=require('../services/staff');
staff.register(router,authenticate,requireAdmin);
router.put('/orders/:id/payment-link',authenticate,requireAdmin,require('./payments').startFromPanel);
router.get('/connections/mail',authenticate,requireAdmin,asyncHandler(async(req,res)=>{
    const report = await require('../services/mailStatus').diagnose();
    res.set('Cache-Control','private, no-store').json(report);
}));
router.get('/connections',authenticate,requireAdmin,asyncHandler(async(req,res)=>{
    const wa=require('../services/whatsapp');
    const sentoo=require('../services/sentoo');
    const {rows:[dbState]}=await db.query("SELECT to_regclass('products') IS NOT NULL AS catalog,to_regclass('directus_collections') IS NOT NULL AS directus");
    const hasProducts=dbState.catalog && (await db.query('SELECT 1 FROM products LIMIT 1')).rowCount>0;
    const cache=await require('../utils/redis').ping().catch(()=>null);
    res.set('Cache-Control','no-store').json({
        ...dbState,hasProducts,
        payments:!sentoo.isConfigured()?'off':process.env.SENTOO_SANDBOX==='false'?'live':'sandbox',
        whatsapp:wa.isConfigured(),signed:!!(process.env.WHATSAPP_APP_SECRET&&process.env.WHATSAPP_VERIFY_TOKEN),
        gps:require('../services/tracking').enabled()&&cache==='PONG',
        auto:process.env.DELIVERY_MESSAGES==='true'
    });
}));
router.get('/orders', authenticate, staff.access('driver','pack'), asyncHandler(async (req, res) => {
    let query = `
        SELECT o.id, o.channel,o.subtotal,o.discount,o.delivery_fee, o.order_number, o.status, o.total, o.payment_method,
               o.shipping_address, o.created_at, o.payment_status, o.notes, o.fulfilment, o.run_id,
               o.packing_stage,o.retry_state,o.retry_fee,o.dispatch_decision,o.appointment,o.priority,o.customer_issue,o.exception,o.recipient,o.reserved_until,
               CASE WHEN o.fulfilment='pickup' THEN 'pickup' ELSE z.slug END AS area,
               r.closed, (SELECT status FROM whatsapp_messages WHERE direction='outbound' AND order_id=o.id ORDER BY created_at DESC LIMIT 1) AS wa_status,
               (SELECT string_agg(kind,', ') FROM shipping_notices n WHERE n.order_id=o.id AND n.result='failed') AS failed_messages,
               o.handoff_code IS NOT NULL AS needs_code,
               (SELECT json_agg(e ORDER BY e.id) FROM fulfilment_events e WHERE e.order_id=o.id) AS history,
               o.delivery_date::text, o.delivery_time_slot,
               (SELECT json_agg(json_build_object('id',id,'brand',brand,'ref',product_sku,'verified',verified,'missing',missing,'name', product_name, 'quantity', quantity,
                   'size', size, 'color', color)) FROM order_items WHERE order_id=o.id) AS items,
               coalesce(u.email,o.guest_email) AS email, u.first_name, u.last_name
        FROM orders o
        LEFT JOIN run_calendar r ON r.id=o.run_id
        LEFT JOIN delivery_zones z ON z.id=o.delivery_zone_id
        LEFT JOIN users u ON o.user_id = u.id
    `;
    res.json(await require('../services/orderFilters')(req,query));
}));

// ===========================================
// PUT /api/admin/orders/:id
// Update order status (admin only)
// ===========================================
router.put('/orders/:id', authenticate, staff.access('pack','driver'), asyncHandler(async (req, res) => {
    const { id } = req.params;
    const { status, runId, received, failed, code, recipient } = req.body;
    const { rows: [old] } = await db.query(
        'SELECT *, delivery_date::text AS day FROM orders WHERE id=$1', [id]);
    if (!old) return res.status(404).json({ error: 'Order not found' });
    const oldStatus = old.status;
    const next = { pending: 'confirmed', awaiting_payment: 'confirmed', confirmed: 'processing',
        processing: 'shipped', shipped: 'delivered' };
    const scheduling = runId !== undefined;
    const failure = failed !== undefined;
    if (!next[oldStatus] || (status !== oldStatus && status !== next[oldStatus] && !(failure && status==='processing')))
        return res.status(409).json({error:'Refresh and follow the order steps.'});
    if (failure && (oldStatus!=='shipped' || status!=='processing' || scheduling ||
        !['absent','unsafe','address'].includes(failed))) return res.sendStatus(400);
    if (scheduling && (!Number.isInteger(runId) || runId===old.run_id || oldStatus==='shipped' || status!==oldStatus))
        return res.status(400).json({error:'Choose a new window before departure.'});
    const {stage,retryFee,settleRetry}=req.body;
    const delivery=old.fulfilment==='delivery';
    const nextStage=!old.packing_stage?'prepared':delivery && old.packing_stage==='prepared' && old.dispatch_decision==='accepted'?'assigned':null;
    if(stage!==undefined && (!nextStage || stage!==nextStage || oldStatus!=='processing' || status!==oldStatus || scheduling))
        return res.status(409).json({error:'Check packing and accept the stop before assigning.'});
    if(retryFee!==undefined && (!delivery || !failure || !Number.isFinite(retryFee) || retryFee<0 ||
        retryFee>99999 || Number(retryFee.toFixed(2))!==retryFee)) return res.sendStatus(400);
    if(settleRetry!==undefined && (oldStatus!=='processing' || status!==oldStatus ||
        !(settleRetry==='paid' && old.retry_state==='accepted' || settleRetry==='waived' && ['proposed','declined','accepted'].includes(old.retry_state))))
        return res.status(409).json({error:'Review customer consent first.'});
    if((scheduling || status==='shipped') && ['proposed','accepted','declined'].includes(old.retry_state))
        return res.status(409).json({error:'Resolve the redelivery fee first.'});
    if(stage==='prepared' && (await db.query('SELECT FROM order_items WHERE order_id=$1 AND (verified IS NOT TRUE OR missing)',[id])).rowCount)
        return res.status(409).json({error:'Verifica todos los productos antes de cerrar el paquete.'});
    if(status==='shipped' && old.packing_stage!==(delivery?'assigned':'prepared'))
        return res.status(409).json({error:'Finish preparation and route assignment first.'});
    if (status==='shipped' && old.dispatch_decision!=='accepted')
        return res.status(409).json({error:'Accept the stop and set a time first.'});
    if (!failure && !settleRetry && ['processing','shipped'].includes(status) && !scheduling &&
        (!old.run_id || !(await db.query('SELECT id FROM run_calendar WHERE id=$1 AND NOT closed',[old.run_id])).rowCount))
        return res.status(409).json({error:'Reschedule before packing or departure.'});
    if (status==='delivered' && old.handoff_code && (code!==old.handoff_code ||
        typeof recipient!=='string' || !recipient.trim() || recipient.length>120))
        return res.status(400).json({error:'Check the recipient and customer code.'});
    const manual = ['bank_transfer','whatsapp'].includes(old.payment_method)
        || (old.payment_method === 'cod' && status === 'delivered');
    if (received && (!manual || received !== true))
        return res.status(400).json({ error: 'Cannot confirm this payment manually.' });
    const paid = old.payment_status === 'paid' || received === true;
    if (!paid && (status === 'delivered' || (old.payment_method !== 'cod' && status !== 'pending' && status !== 'awaiting_payment')))
        return res.status(409).json({ error: 'Verify payment before proceeding.' });

    const transition = connection => connection.query(`
        WITH changed AS (
            UPDATE orders SET status=$2, run_id=$3, exception=$4,
                packing_stage=CASE WHEN $5 OR (run_id IS DISTINCT FROM $3 AND packing_stage='assigned') THEN 'prepared'
                    ELSE coalesce($11,packing_stage) END,
                retry_fee=CASE WHEN $5 THEN $12::numeric ELSE retry_fee END,
                retry_state=CASE WHEN $5 THEN CASE WHEN $12::numeric>0 THEN 'proposed' END ELSE coalesce($13,retry_state) END,
                appointment=CASE WHEN $5 OR run_id IS DISTINCT FROM $3 THEN NULL ELSE appointment END,
                dispatch_decision=CASE WHEN $5 OR run_id IS DISTINCT FROM $3 THEN 'requested' ELSE dispatch_decision END,
                delivery_date=CASE WHEN $5 THEN NULL ELSE delivery_date END,
                delivery_time_slot=CASE WHEN $5 THEN NULL ELSE delivery_time_slot END,
                recipient=$6, payment_status=CASE WHEN $7 THEN 'paid' ELSE payment_status END
            WHERE id=$1 AND status=$8 AND payment_status=$9 AND run_id IS NOT DISTINCT FROM $10
              AND packing_stage IS NOT DISTINCT FROM $14 AND retry_state IS NOT DISTINCT FROM $15 AND dispatch_decision=$16 AND payment_method=$18 AND ($17::uuid IS NULL OR EXISTS (SELECT FROM delivery_runs WHERE id=orders.run_id AND driver_id=$17))
            RETURNING *
        )
        SELECT *, delivery_date::text AS delivery_date FROM changed`,
        [id,status,failure ? null : runId ?? old.run_id, failure ? failed : scheduling ? null : old.exception,
         failure,status==='delivered' ? recipient?.trim() : null,received===true,oldStatus,old.payment_status,old.run_id,
         stage,retryFee,settleRetry,old.packing_stage,old.retry_state,old.dispatch_decision,req.staff==='driver'?req.user.id:null,old.payment_method]);
    let result;
    try {
        result = received === true
            ? await settleDispatch(db, { id, adminId: req.user.id, body: req.body }, transition)
            : await transition(db);
    } catch (error) {
        if (error.statusCode) return res.status(error.statusCode).json({ error: error.message });
        throw error;
    }
    const updatedOrder=result.rows[0];
    if (!updatedOrder) return res.status(409).json({ error: 'Order changed. Refresh and retry.' });

    delete updatedOrder.handoff_code;
    if (oldStatus==='shipped' && status!=='shipped') await require('../services/tracking').stop(id).catch(()=>{});
    const kind=failure?'incident':scheduling?'rescheduled':stage==='prepared' && !failure && !old.packing_stage?'prepared':
      status!==oldStatus?(status==='shipped'&&!delivery?'pickup':status):null;
    const justPaid = old.payment_status!=='paid' && updatedOrder.payment_status==='paid';
    const notices = require('../services/trackingNotice');
    if (justPaid) notices.notify(updatedOrder,'paid').catch(()=>console.warn('Payment notification failed'));
    if(kind && (delivery||kind!=='prepared') && !(kind==='confirmed' && paid))
        notices.notify(updatedOrder,kind).catch(()=>console.warn('Notice failed'));
    res.json({order:staff.project(updatedOrder,req.staff),message:'Order updated successfully'});
}));

// ===========================================
// GET /api/admin/stats
// Dashboard statistics (admin only)
// ===========================================
router.get('/stats', authenticate, requireAdmin, asyncHandler(async (req, res) => {
    const [usersCount, ordersCount, recentOrders, revenue] = await Promise.all([
        db.query('SELECT COUNT(*) as count FROM users'),
        db.query('SELECT COUNT(*) as count FROM orders'),
        db.query(`
            SELECT COUNT(*) as count, status
            FROM orders
            GROUP BY status
        `),
        db.query(`
            SELECT COALESCE(SUM(total), 0) as total_revenue
            FROM orders
            WHERE payment_status='paid' AND status <> 'cancelled'
        `)
    ]);

    res.json({
        totalUsers: parseInt(usersCount.rows[0].count),
        totalOrders: parseInt(ordersCount.rows[0].count),
        ordersByStatus: recentOrders.rows,
        totalRevenue: parseFloat(revenue.rows[0].total_revenue || 0)
    });
}));

const { runs, validPoint } = require('../services/fulfilment');

router.get('/calendar', authenticate, requireAdmin, asyncHandler(async (req,res) => {
    const zones = await db.query("SELECT slug,name,polygon,fee,free_enabled,is_active,route_cutoff FROM delivery_zones WHERE slug IN ('near','far','bandabou') OR slug LIKE 'custom-%' ORDER BY sort_order");
    const settings=(await db.query("SELECT key,value FROM settings WHERE key IN ('free_delivery_threshold','dispatch_policy','tracking')")).rows;
    const values=Object.fromEntries(settings.map(s=>[s.key,s.value]));
    const holidays=(await db.query('SELECT day::text FROM service_holidays ORDER BY day')).rows.map(h=>h.day);
    const weekly=(await db.query('SELECT * FROM weekly_routes ORDER BY weekday,window_label')).rows;
    res.json({sentoo:require('../services/sentoo').isCheckoutReady(),sandbox:process.env.SENTOO_SANDBOX!=='false',tracking:{seconds:20,retry:0,auto:false,...values.tracking,messages:{...require('../services/trackingNotice').defaults,...values.tracking?.messages}},
        live:require('../services/tracking').enabled(),automatic:process.env.DELIVERY_MESSAGES==='true',messaging:require('../services/whatsapp').isConfigured(),runs:await runs(true),zones:zones.rows,weekly,holidays,
        policy:{...values.dispatch_policy,threshold:values.free_delivery_threshold}});

}));

router.put('/calendar/zone/:slug', authenticate, requireAdmin, asyncHandler(async (req,res) => {
    const ring = req.body.polygon;
    if ((!['near','far','bandabou'].includes(req.params.slug)&&!req.params.slug.startsWith('custom-')) || !Array.isArray(ring) || ring.length>100 ||
        (ring.length && ring.length<3) || !ring.every(p=>Array.isArray(p) && p.length===2 && validPoint(p)))
        return res.status(400).json({error:'Invalid zone boundary'});
    await db.query('UPDATE delivery_zones SET polygon=$1 WHERE slug=$2',[JSON.stringify(ring),req.params.slug]);
    res.json({saved:true});
}));

require('../services/routeReport')(router,authenticate,requireAdmin);
require('../services/dispatch')(router,authenticate,requireAdmin);
module.exports = router;
