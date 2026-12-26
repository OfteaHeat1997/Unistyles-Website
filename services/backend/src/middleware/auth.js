const db = require('../utils/db');
const sessions = require('../services/accountSessions');

async function authenticate(req, res, next) {
    const header = req.get('Authorization') || '';
    const match = /^Bearer ([^\s]+)$/i.exec(header);
    if (!match) return res.status(401).json({ error: 'Authentication required.' });
    try {
        req.user = await sessions.authenticate(match[1]);
        req.token = match[1];
        res.set('Cache-Control', 'private, no-store');
        // The delivery service uses this request context to record the acting user.
        return db.actor ? db.actor.run(req.user.id, next) : next();
    } catch (error) {
        if (error.statusCode === 401) return res.status(401).json({ error: 'Please sign in again.' });
        return res.status(503).json({ error: 'Account service is temporarily unavailable.' });
    }
}

// Guest checkout stays available without an Authorization header. An expired
// session must never silently become a different guest identity.
function optionalAuth(req, res, next) {
    return req.get('Authorization') ? authenticate(req, res, next) : next();
}

/**
 * Admin only middleware.
 * Re-checks is_admin from database (not just JWT) for security.
 */
const adminOnly = async (req, res, next) => {
    if (!req.user) {
        return res.status(403).json({ error: 'Admin access required' });
    }

    // Re-verify admin status from DB (JWT could be stale)
    try {
        const result = await db.query(
            'SELECT is_admin FROM users WHERE id = $1',
            [req.user.id]
        );

        if (result.rows.length === 0 || !result.rows[0].is_admin) {
            return res.status(403).json({ error: 'Admin access required' });
        }

        next();
    } catch (err) {
        console.error('Admin check DB error:', err.message);
        return res.status(500).json({ error: 'Authorization check failed' });
    }
};

module.exports = { authenticate, optionalAuth, adminOnly };
