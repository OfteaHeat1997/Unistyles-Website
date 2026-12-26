// ===========================================
// DELIVERY ROUTES — single source of truth for zones, fees, ETA.
// ===========================================

const express = require('express');
const router = express.Router();
const { query, validationResult } = require('express-validator');
const { asyncHandler } = require('../middleware/errorHandler');
const db = require('../utils/db');

// Internal helpers ---------------------------------------------------------

async function getFreeShippingThreshold(client = db) {
    const { rows } = await client.query("SELECT value FROM settings WHERE key='free_delivery_threshold'");
    return Number(rows[0]?.value ?? 100);
}

const { zoneAt, runs } = require('../services/fulfilment');
router.post('/quote', asyncHandler(async(req,res)=>{
    const zone = await zoneAt(req.body);
    const windows = await runs();
    const policy=(await db.query("SELECT value FROM settings WHERE key='dispatch_policy'")).rows[0].value;
    const coordinatePickup=!(await db.query("SELECT 1 FROM delivery_runs WHERE area='pickup' LIMIT 1")).rowCount;
    res.set('Cache-Control','no-store').json({zone,policy,coordinatePickup, runs:windows.filter(r=>r.area==='pickup'||r.area===zone?.slug),
        threshold:await getFreeShippingThreshold()});
}));

router.getFreeShippingThreshold = getFreeShippingThreshold;

// ===========================================
// GET /api/delivery/zones
// Returns every active zone + the global free-shipping threshold.
// ===========================================
router.get('/zones', asyncHandler(async (req, res) => {
    const [zonesResult, threshold] = await Promise.all([
        db.query(
            `SELECT id, slug, name, fee, free_enabled, free_threshold, estimated_days, color, sort_order, neighborhoods
             FROM delivery_zones
             WHERE is_active = true AND (slug IN ('near','far','bandabou') OR slug LIKE 'custom-%')
             ORDER BY sort_order ASC, id ASC`
        ),
        getFreeShippingThreshold()
    ]);

    res.json({
        policy:(await db.query("SELECT value FROM settings WHERE key='dispatch_policy'")).rows[0].value,
        freeShippingThreshold: threshold,
        zones: zonesResult.rows.map(z => ({
            id: z.id,
            slug: z.slug,
            name: z.name,
            fee: parseFloat(z.fee),
            freeThreshold: z.free_enabled ? threshold : null,
            estimatedDays: z.estimated_days,
            color: z.color,
            sortOrder: z.sort_order,
            neighborhoods: z.neighborhoods || []
        }))
    });
}));

// ===========================================
// GET /api/delivery/calculate?lat=12.1&lng=-68.9&subtotal=120
// Returns the actual fee a customer would pay.
// ===========================================
router.get('/calculate',
    [
        query('subtotal').isFloat({ min: 0 }).withMessage('subtotal must be a positive number')
    ],
    asyncHandler(async (req, res) => {
        const errors = validationResult(req);
        if (!errors.isEmpty()) {
            return res.status(400).json({ errors: errors.array() });
        }

        const area = req.query.area;
        const subtotal = parseFloat(req.query.subtotal);

        const [zone, threshold] = await Promise.all([
            zoneAt({lat:Number(req.query.lat),lng:Number(req.query.lng)}),
            getFreeShippingThreshold()
        ]);

        if (!zone) {
            const free = false;
            return res.json({ area, zone: null, fee: free ? 0 : null, requiresConfirmation: true,
                freeShippingThreshold: threshold, qualifiesForFreeShipping: free });
        }
        const baseFee = parseFloat(zone.fee);
        const qualifiesForFreeShipping = zone.free_enabled && subtotal >= threshold;
        const fee = qualifiesForFreeShipping ? 0 : baseFee;

        res.json({
            area,
            zone: {
                id: zone.id,
                slug: zone.slug,
                name: zone.name,
                color: zone.color,
                estimatedDays: zone.estimated_days
            },
            baseFee,
            fee,
            freeShippingThreshold: threshold,
            qualifiesForFreeShipping
        });
    })
);

module.exports = router;
