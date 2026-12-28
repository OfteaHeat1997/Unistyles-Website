// ===========================================
// AUTHENTICATION ROUTES
// ===========================================

const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const { body, validationResult } = require('express-validator');
const { authenticate } = require('../middleware/auth');
const sessions = require('../services/accountSessions');
const { passwordRule, validationMessages } = require('../utils/accountValidation');

router.use((req, res, next) => {
    res.set('Cache-Control', 'private, no-store');
    next();
});

function sessionError(res, error) {
    return error.statusCode === 401
        ? res.status(401).json({ error: 'Please sign in again.' })
        : res.status(503).json({ error: 'Account service is temporarily unavailable.' });
}
const { asyncHandler } = require('../middleware/errorHandler');
const db = require('../utils/db');
const mail = require('../services/mail');

// Public feature flags only. Never return table names, account data or credentials.
router.get('/availability', asyncHandler(async (req, res) => {
    const { rows: [state] } = await db.query(`
        SELECT count(*) = 10 AS ready FROM pg_attribute
        WHERE attrelid = to_regclass('users') AND NOT attisdropped
          AND attname IN ('id','email','password_hash','first_name','last_name','is_admin','is_verified','phone','created_at','updated_at')`);
    const signIn = state?.ready === true;
    const accountMail = signIn && await mail.available();
    res.json({ signIn, register: accountMail, recovery: accountMail });
}));

// Test the common service before looking up an address. Never reveal its status per recipient.
const requireAccountEmail = asyncHandler(async (req, res, next) => {
    if (!await mail.available()) {
        return res.status(503).json({ error: 'Account email is temporarily unavailable. Please try again later or contact the store.' });
    }
    next();
});

// Keep SMTP latency, provider errors and private links out of the public response.
function sendAccountMessage(user, reset = false) {
    Promise.resolve().then(() => {
        const notifications = require('../utils/notifications');
        if (reset) {
            const url = mail.publicOrigin() + '/reset-password?token=' + sessions.resetLinkToken(user);
            return notifications.sendPasswordResetEmail(user, url);
        }
        const token = require('jsonwebtoken').sign(
            { id: user.id, purpose: 'email-verification' }, process.env.JWT_SECRET, { expiresIn: '7d' }
        );
        return notifications.sendVerificationEmail(user, mail.publicOrigin() + '/verify-email?token=' + token);
    }).catch(() => console.error('Account email delivery was not confirmed.'));
}

// ===========================================
// POST /api/auth/register
// ===========================================
router.post('/register', requireAccountEmail,
    [
        body('email').isString().bail().isEmail().normalizeEmail(),
        passwordRule('password'),
        body('firstName').trim().notEmpty(),
        body('lastName').trim().notEmpty(),
        body('phone').optional().trim()
    ],
    asyncHandler(async (req, res) => {
        const errors = validationResult(req);
        if (!errors.isEmpty()) {
            return res.status(400).json({ errors: validationMessages(errors) });
        }

        const { email, password, firstName, lastName, phone } = req.body;

        // Rely on the unique email constraint even for concurrent registration attempts.
        // Never modify existing credentials or remove an account after an SMTP failure.
        const passwordHash = await bcrypt.hash(password, 12);
        const result = await db.query(
            `INSERT INTO users (email, password_hash, first_name, last_name, phone, is_verified)
             VALUES ($1, $2, $3, $4, $5, false)
             ON CONFLICT (email) DO NOTHING
             RETURNING id, email, first_name`,
            [email, passwordHash, firstName, lastName, phone]
        );
        if (result.rows[0]) sendAccountMessage(result.rows[0]);
        res.status(202).json({
            message: 'If your account needs verification, check your inbox or sign in to request another link.',
            needsVerification: true
        });
    })
);

// ===========================================
// POST /api/auth/verify-email
// Verifies user email with token from email link
// ===========================================
router.post('/verify-email',
    [body('token').isString().notEmpty().isLength({max: 4096}).withMessage('Verification token required')],
    asyncHandler(async (req, res) => {
        const errors = validationResult(req);
        if (!errors.isEmpty()) {
            return res.status(400).json({ errors: validationMessages(errors) });
        }

        const { token } = req.body;

        try {
            const jwt = require('jsonwebtoken');
            const decoded = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });

            if (decoded.purpose !== 'email-verification') {
                return res.status(400).json({ error: 'Invalid verification token' });
            }

            // Mark user as verified
            const result = await db.query(
                'UPDATE users SET is_verified = true, updated_at = NOW() WHERE id = $1 AND is_verified IS NOT TRUE RETURNING id',
                [decoded.id]
            );

            if (result.rows.length === 0) {
                return res.status(400).json({ error: 'Link already used or invalid. Please sign in or request a new link.' });
            }

            res.json({ message: 'Email verified successfully! You can now log in.' });
        } catch (err) {
            if (err.name === 'TokenExpiredError') {
                return res.status(400).json({ error: 'Verification link has expired. Request a new link from Sign In.' });
            }
            return res.status(400).json({ error: 'Invalid verification token' });
        }
    })
);

// ===========================================
// POST /api/auth/resend-verification
// Resend email verification link
// ===========================================
router.post('/resend-verification', requireAccountEmail,
    [body('email').isString().bail().isEmail().normalizeEmail()],
    asyncHandler(async (req, res) => {
        const errors = validationResult(req);
        if (!errors.isEmpty()) {
            return res.status(400).json({ errors: validationMessages(errors) });
        }

        const { email } = req.body;
        const result = await db.query(
            'SELECT id, email, first_name, is_verified FROM users WHERE email = $1',
            [email]
        );

        const user = result.rows[0];
        if (user && !user.is_verified) sendAccountMessage(user);
        res.json({ message: 'If the account needs verification, check your inbox for the next steps.' });
    })
);

// ===========================================
// POST /api/auth/login
// ===========================================
router.post('/login',
    [
        body('email').isString().bail().isEmail().normalizeEmail(),
        body('password').isString().notEmpty().isLength({ max: 1024 })
    ],
    asyncHandler(async (req, res) => {
        const errors = validationResult(req);
        if (!errors.isEmpty()) {
            return res.status(400).json({ errors: validationMessages(errors) });
        }

        const { email, password } = req.body;

        // Find user
        const result = await db.query(
            'SELECT * FROM users WHERE email = $1',
            [email]
        );

        if (result.rows.length === 0) {
            return res.status(401).json({ error: 'Invalid email or password' });
        }

        const user = result.rows[0];

        // Verify password
        const isValidPassword = await bcrypt.compare(password, user.password_hash);
        if (!isValidPassword) {
            return res.status(401).json({ error: 'Invalid email or password' });
        }

        // Check email verification
        if (!user.is_verified) {
            return res.status(403).json({
                error: 'Please verify your email before logging in. Check your inbox for the verification link.',
                needsVerification: true,
                email: user.email
            });
        }

        let active;
        try { active = await sessions.start(user); }
        catch (error) { return sessionError(res, error); }

        res.json({
            message: 'Login successful',
            user: {
                id: user.id,
                email: user.email,
                firstName: user.first_name,
                lastName: user.last_name,
                role: user.is_admin ? 'admin' : (user.logistics_role || 'customer')
            },
            ...active
        });
    })
);

// ===========================================
// POST /api/auth/refresh
// ===========================================
router.post('/refresh', asyncHandler(async (req, res) => {
    try { res.json(await sessions.refresh(req.body?.refreshToken)); }
    catch (error) { return sessionError(res, error); }
}));

// ===========================================
// GET /api/auth/me
// ===========================================
router.get('/me', authenticate, asyncHandler(async (req, res) => {
    const result = await db.query(
        "SELECT id, email, first_name, last_name, phone, is_admin, to_jsonb(u)->>'logistics_role' AS logistics_role, created_at FROM users u WHERE id = $1",
        [req.user.id]
    );

    if (result.rows.length === 0) {
        return res.status(404).json({ error: 'User not found' });
    }

    const user = result.rows[0];
    res.json({
        user: {
            id: user.id,
            email: user.email,
            firstName: user.first_name,
            lastName: user.last_name,
            phone: user.phone,
            role: user.is_admin ? 'admin' : (user.logistics_role || 'customer'),
            createdAt: user.created_at
        }
    });
}));

// ===========================================
// POST /api/auth/logout
// Sign out even when the access token has expired. Never log the credentials.
router.post('/logout', asyncHandler(async (req, res) => {
    const access = (req.get('Authorization') || '').match(/^Bearer ([^\s]+)$/i)?.[1];
    try {
        await sessions.logout(access, req.body?.refreshToken);
        return res.json({ message: 'Logged out successfully' });
    } catch (error) { return sessionError(res, error); }
}));

// ===========================================
// POST /api/auth/forgot-password
// Sends a password reset link via email
// ===========================================
router.post('/forgot-password', requireAccountEmail,
    [body('email').isString().bail().isEmail().normalizeEmail()],
    asyncHandler(async (req, res) => {
        const errors = validationResult(req);
        if (!errors.isEmpty()) {
            return res.status(400).json({ errors: validationMessages(errors) });
        }

        const { email } = req.body;

        // Find user (always return success to prevent email enumeration)
        const result = await db.query('SELECT id, email, first_name, password_hash FROM users WHERE email = $1', [email]);

        if (result.rows[0]) sendAccountMessage(result.rows[0], true);
        res.json({ message: 'If the account exists, check your inbox for reset instructions.' });
    })
);

// ===========================================
// POST /api/auth/reset-password
// Resets password using the reset token
// ===========================================
router.post('/reset-password',
    [body('token').isString().notEmpty().isLength({ max: 4096 }), passwordRule('password')],
    asyncHandler(async (req, res) => {
        const errors = validationResult(req);
        if (!errors.isEmpty()) return res.status(400).json({ errors: validationMessages(errors) });
        const invalid = () => res.status(400).json({ error: 'This link expired or was already used. Request a new one.' });
        let user;
        try { user = await sessions.resetAccount(req.body.token); }
        catch (error) { return error.statusCode === 401 ? invalid() : sessionError(res, error); }
        const hash = await bcrypt.hash(req.body.password, 12);
        // Only one use can succeed, even if requests arrive in parallel.
        const result = await db.query(
            'UPDATE users SET password_hash = $1, updated_at = NOW() WHERE id = $2 AND password_hash = $3 RETURNING id',
            [hash, user.id, user.password_hash]
        );
        if (!result.rows.length) return invalid();
        res.json({ message: 'Password has been reset successfully. Please sign in again.', signInRequired: true });
    })
);

module.exports = router;
