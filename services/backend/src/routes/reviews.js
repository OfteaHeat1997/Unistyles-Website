// ===========================================
// REVIEWS ROUTES
// ===========================================

const express = require('express');
const router = express.Router();
const { body, param, query, validationResult } = require('express-validator');
const { asyncHandler } = require('../middleware/errorHandler');
const { authenticate } = require('../middleware/auth');
const { validationMessages } = require('../utils/accountValidation');
const db = require('../utils/db');
const { DEFAULT_PAGE, DEFAULT_LIMIT } = require('../constants');
const productRange = { min: 1, max: 2147483647 };
router.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
});

// The legacy schema uses UUID product keys. Do not mix it with Directus integer IDs.
// Check the deployed type before reading or writing a review. No schema changes here.
const checkProductKey = asyncHandler(async (req, res, next) => {
    const { rows } = await db.query(
        "SELECT atttypid::regtype::text AS type FROM pg_attribute WHERE attrelid = to_regclass('reviews') AND attname = 'product_id' AND NOT attisdropped"
    );
    if (!['integer', 'bigint', 'smallint'].includes(rows[0]?.type)) {
        return res.status(503).json({ error: 'Product reviews are temporarily unavailable.' });
    }
    next();
});

// ===========================================
// GET /api/reviews/product/:productId
// Get reviews for a product (public)
// ===========================================
router.get('/product/:productId', checkProductKey,
    [
        param('productId').isInt(productRange).withMessage('Valid product ID required'),
        query('page').optional().isString().bail().isInt(productRange).toInt(),
        query('limit').optional().isString().bail().isInt({ min: 1, max: 50 }).toInt()
    ],
    asyncHandler(async (req, res) => {
        const errors = validationResult(req);
        if (!errors.isEmpty()) {
            return res.status(400).json({ errors: errors.array() });
        }

        const { productId } = req.params;
        const page = parseInt(req.query.page) || DEFAULT_PAGE;
        const limit = parseInt(req.query.limit) || DEFAULT_LIMIT;
        const offset = (page - 1) * limit;

        // Only show approved reviews publicly
        const result = await db.query(`
            SELECT r.id, r.rating, r.title, r.comment, r.is_verified, r.created_at,
                   u.first_name, u.last_name
            FROM reviews r
            LEFT JOIN users u ON r.user_id = u.id
            WHERE r.product_id = $1 AND r.is_approved = true
            ORDER BY r.created_at DESC, r.id DESC
            LIMIT $2 OFFSET $3
        `, [productId, limit, offset]);

        // Calculate average rating
        const avgResult = await db.query(
            'SELECT AVG(rating)::numeric(3,2) as avg_rating, COUNT(*) as total_reviews FROM reviews WHERE product_id = $1 AND is_approved = true',
            [productId]
        );

        // Rating distribution
        const distResult = await db.query(
            'SELECT rating, COUNT(*) as count FROM reviews WHERE product_id = $1 AND is_approved = true GROUP BY rating ORDER BY rating DESC',
            [productId]
        );

        const distribution = {};
        for (let i = 5; i >= 1; i--) {
            const found = distResult.rows.find(r => r.rating === i);
            distribution[i] = parseInt(found?.count || 0);
        }

        res.json({
            reviews: result.rows.map(r => ({
                id: r.id,
                rating: r.rating,
                title: r.title,
                comment: r.comment,
                isVerified: r.is_verified,
                author: r.first_name ? `${r.first_name} ${r.last_name?.charAt(0) || ''}.` : 'Anonymous',
                createdAt: r.created_at
            })),
            summary: {
                averageRating: parseFloat(avgResult.rows[0].avg_rating) || 0,
                totalReviews: parseInt(avgResult.rows[0].total_reviews),
                distribution
            },
            pagination: {
                page,
                limit,
                total: Number(avgResult.rows[0].total_reviews),
                totalPages: Math.ceil(Number(avgResult.rows[0].total_reviews) / limit)
            }
        });
    })
);

// ===========================================
// POST /api/reviews
// Submit a review (authenticated)
// ===========================================
router.post('/',
    authenticate, checkProductKey,
    [
        body('productId').custom(v => ['string','number'].includes(typeof v)).bail().isInt(productRange).withMessage('Product ID required').toInt(),
        body('rating').custom(v => ['string','number'].includes(typeof v)).bail().isInt({ min: 1, max: 5 }).withMessage('Rating must be 1-5').toInt(),
        body('title').optional().isString().bail().trim().isLength({ max: 200 }),
        body('comment').optional().isString().bail().trim().isLength({ max: 2000 }),
        body('orderId').optional().isString().bail().isUUID()
    ],
    asyncHandler(async (req, res) => {
        const errors = validationResult(req);
        if (!errors.isEmpty()) {
            return res.status(400).json({ errors: validationMessages(errors) });
        }

        const { productId, rating, title, comment, orderId } = req.body;

        // Never attach an order supplied by a client unless it belongs to this user
        // and contains this item. Derive verification from the same row we save.
        const { rows: [product] } = await db.query(`
            SELECT (SELECT o.id FROM orders o JOIN order_items oi ON o.id = oi.order_id
                    WHERE o.user_id = $2 AND oi.product_id = p.id AND o.status = 'delivered'
                      AND ($3::uuid IS NULL OR o.id = $3)
                    ORDER BY o.created_at DESC, o.id DESC LIMIT 1) AS purchase
            FROM products p WHERE p.id = $1
        `, [productId, req.user.id, orderId || null]);
        if (!product) return res.status(404).json({ error: 'Product not found.' });
        if (orderId && !product.purchase) return res.status(400).json({ error: 'Could not verify this purchase.' });
        const result = await db.query(`
            INSERT INTO reviews (product_id, user_id, order_id, rating, title, comment, is_verified, is_approved)
            SELECT $1, $2, $3, $4, $5, $6, $7, true
            WHERE NOT EXISTS (SELECT 1 FROM reviews WHERE product_id=$1 AND user_id=$2)
            ON CONFLICT DO NOTHING
            RETURNING id, rating, title, comment, is_verified, created_at
        `, [productId, req.user.id, product.purchase, rating, title || null, comment || null, Boolean(product.purchase)]);
        if (!result.rowCount) return res.status(409).json({ error: 'You have already reviewed this product.' });

        const review = result.rows[0];

        res.status(201).json({
            message: 'Review submitted successfully',
            review: {
                id: review.id,
                rating: review.rating,
                title: review.title,
                comment: review.comment,
                isVerified: review.is_verified,
                createdAt: review.created_at
            }
        });
    })
);

// ===========================================
// DELETE /api/reviews/:id
// Delete own review (authenticated)
// ===========================================
router.delete('/:id',
    authenticate, checkProductKey,
    [param('id').isUUID().withMessage('Valid review ID required')],
    asyncHandler(async (req, res) => {
        const errors = validationResult(req);
        if (!errors.isEmpty()) {
            return res.status(400).json({ errors: errors.array() });
        }

        const result = await db.query(
            'DELETE FROM reviews WHERE id = $1 AND user_id = $2 RETURNING id',
            [req.params.id, req.user.id]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Review not found or not authorized' });
        }

        res.json({ message: 'Review deleted' });
    })
);

module.exports = router;
