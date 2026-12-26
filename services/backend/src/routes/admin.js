// ===========================================
// ADMIN ROUTES
// ===========================================

const express = require('express');
const router = express.Router();
const { asyncHandler } = require('../middleware/errorHandler');
const { authenticate, adminOnly: requireAdmin } = require('../middleware/auth');
const db = require('../utils/db');
const { sendOrderStatusUpdate } = require('../utils/notifications');
const { confirmManualPayment } = require('../services/manualPayment');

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
router.get('/orders', authenticate, requireAdmin, asyncHandler(async (req, res) => {
    const paging = pagination(req.query);
    const { status = '' } = req.query;
    if (!paging || typeof status !== 'string') return res.status(400).json({ error: 'Invalid list options' });
    const { page, limit, offset } = paging;

    let query = `
        SELECT o.id, o.order_number, o.status, o.total, o.payment_method,
               o.payment_status, o.created_at, o.guest_name,
               COALESCE(u.email, o.guest_email) AS email, u.first_name, u.last_name
        FROM orders o
        LEFT JOIN users u ON o.user_id = u.id
    `;
    let countQuery = 'SELECT COUNT(*) as count FROM orders';
    let params = [];
    let countParams = [];

    if (status) {
        query += ` WHERE o.status = $1`;
        countQuery += ` WHERE status = $1`;
        params.push(status);
        countParams.push(status);
    }

    query += ` ORDER BY o.created_at DESC, o.id DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`;
    params.push(limit, offset);

    const [orders, countResult] = await Promise.all([
        db.query(query, params),
        db.query(countQuery, countParams)
    ]);

    res.json({
        orders: orders.rows,
        total: parseInt(countResult.rows[0].count),
        page: parseInt(page),
        limit: parseInt(limit),
        totalPages: Math.ceil(countResult.rows[0].count / limit)
    });
}));

router.post('/orders/:id/confirm-payment', authenticate, requireAdmin, asyncHandler(async (req, res) => {
    res.set('Cache-Control', 'no-store');
    try {
        const result = await confirmManualPayment(db, { id: req.params.id, adminId: req.user.id, body: req.body });
        res.json(result);
    } catch (error) {
        if (error.statusCode) return res.status(error.statusCode).json({ error: error.message });
        throw error;
    }
}));

// ===========================================
// PUT /api/admin/orders/:id
// Update order status (admin only)
// ===========================================
router.put('/orders/:id', authenticate, requireAdmin, asyncHandler(async (req, res) => {
    const { id } = req.params;
    const { status, notes } = req.body;

    // Payment confirmation and cancellations have separate transactional paths.
    // The admin operation can only advance fulfilment by one step, atomically.
    const previous = new Map([
        ['processing', 'confirmed'],
        ['shipped', 'processing'],
        ['delivered', 'shipped']
    ]);
    if (status === 'cancelled') {
        return res.status(409).json({ error: 'Use the order cancellation action to check payment and restore stock.' });
    }
    if (Object.keys(req.body).some(key => !['status', 'notes'].includes(key)) ||
        (status !== undefined && !previous.has(status)) ||
        (notes !== undefined && (typeof notes !== 'string' || notes.length > 2000)) ||
        (notes === undefined && status === undefined)) {
        return res.status(400).json({ error: 'Invalid fulfilment change.' });
    }

    const result = await db.query(
        `UPDATE orders
         SET status = COALESCE($1, status),
             notes = COALESCE($2, notes),
             updated_at = NOW()
         WHERE id = $3
           AND ($4::text IS NULL OR (
             status::text = $4 AND (payment_status = 'paid'
               OR (payment_method = 'cod' AND payment_status = 'pending_delivery'))
           ))
         RETURNING id, order_number, status, payment_status, payment_method, total,
                   guest_phone, shipping_address, notes, updated_at`,
        [status ?? null, notes ?? null, id, previous.get(status) ?? null]
    );

    if (!result.rows.length) {
        const exists = await db.query('SELECT id FROM orders WHERE id = $1', [id]);
        if (!exists.rows.length) return res.status(404).json({ error: 'Order not found' });
        return res.status(409).json({ error: 'This change is unavailable. Refresh and check the order and payment status.' });
    }

    const order = result.rows[0];
    if (status) {
        sendOrderStatusUpdate(order, status).catch(err =>
            console.error('[Admin] Failed to send status notification:', err.message)
        );
    }

    res.json({
        order: { id: order.id, status: order.status, payment_status: order.payment_status, notes: order.notes, updated_at: order.updated_at },
        message: 'Order updated successfully'
    });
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
            WHERE status <> 'cancelled' AND payment_status = 'paid'
        `)
    ]);

    res.json({
        totalUsers: parseInt(usersCount.rows[0].count),
        totalOrders: parseInt(ordersCount.rows[0].count),
        ordersByStatus: recentOrders.rows,
        totalRevenue: parseFloat(revenue.rows[0].total_revenue || 0)
    });
}));

module.exports = router;
