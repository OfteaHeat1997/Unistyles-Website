// ===========================================
// DELIVERY ROUTES — single source of truth for zones, fees, ETA.
// ===========================================

const express = require('express');
const router = express.Router();
const { query, validationResult } = require('express-validator');
const { asyncHandler } = require('../middleware/errorHandler');
const db = require('../utils/db');

const { getFreeShippingThreshold, deliveryCost } = require('../services/delivery');
const { zoneAt, runs, activeZones, matchingZone, bookableAreas } = require('../services/fulfilment');

async function dispatchPolicy() {
    const { rows: [row] } = await db.query("SELECT value FROM settings WHERE key='dispatch_policy'");
    if (!row?.value) throw Object.assign(new Error('Delivery settings unavailable.'), { statusCode: 503 });
    return row.value;
}

router.post('/quote', asyncHandler(async(req,res)=>{
    const [zones, windows, policy] = await Promise.all([activeZones(), runs(), dispatchPolicy()]);
    const zone = matchingZone(req.body || {}, zones);
    const homeDeliveryAvailable = bookableAreas(zones, windows).size > 0;
    const coordinatePickup=!(await db.query("SELECT 1 FROM delivery_runs WHERE area='pickup' LIMIT 1")).rowCount;
    res.set('Cache-Control','no-store').json({zone,policy,coordinatePickup,homeDeliveryAvailable, runs:windows.filter(r=>r.area==='pickup'||r.area===zone?.slug),
        threshold:await getFreeShippingThreshold(db)});
}));

router.getFreeShippingThreshold = (client = db) => getFreeShippingThreshold(client);

// ===========================================
// GET /api/delivery/zones
// Returns every active zone + the global free-shipping threshold.
// ===========================================
router.get('/zones', asyncHandler(async (req, res) => {
    const [zones, threshold, windows, policy] = await Promise.all([
        activeZones(), getFreeShippingThreshold(db), runs(), dispatchPolicy()
    ]);
    const bookable = bookableAreas(zones, windows);

    res.set('Cache-Control', 'no-store').json({
        policy,
        homeDeliveryAvailable: bookable.size > 0,
        freeShippingThreshold: threshold,
        zones: zones.map(z => ({
            id: z.id,
            slug: z.slug,
            bookable: bookable.has(z.slug),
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
            getFreeShippingThreshold(db)
        ]);

        if (!zone) {
            return res.json({ area, zone: null, ...deliveryCost(null, subtotal, threshold),
                freeShippingThreshold: threshold });
        }
        const { baseFee, fee, qualifiesForFreeShipping } = deliveryCost(zone, subtotal, threshold);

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
