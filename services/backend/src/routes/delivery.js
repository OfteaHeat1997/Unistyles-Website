const express = require('express');
const { query, validationResult } = require('express-validator');
const { asyncHandler } = require('../middleware/errorHandler');
const db = require('../utils/db');
const sentoo = require('../services/sentoo');
const { loadDeliveryCatalog, deliveryQuote } = require('../services/delivery');

const router = express.Router();

function withCatalog(handler) {
    return asyncHandler(async (req, res) => {
        const errors = validationResult(req);
        if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });
        res.set('Cache-Control', 'no-store');
        try {
            const catalog = await loadDeliveryCatalog(db);
            res.json(handler(catalog, req.query));
        } catch (error) {
            if (!error.statusCode) throw error;
            res.status(error.statusCode).json({ error: error.message });
        }
    });
}

router.get('/zones', withCatalog(catalog => ({
    ...catalog, sentooAvailable: sentoo.isCheckoutReady()
})));

router.get('/calculate', [
    query('area').isString().trim().notEmpty(),
    query('subtotal').isString().matches(/^\d+(?:\.\d{1,2})?$/)
], withCatalog((catalog, { area, subtotal }) => deliveryQuote(catalog, area, subtotal)));

module.exports = router;
