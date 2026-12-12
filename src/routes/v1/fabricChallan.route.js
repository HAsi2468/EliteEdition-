const express = require('express');
const router = express.Router();
const c = require('../../controllers/fabricChallan.controller');
const { clientTenancyGuard, verifyRecordOwnership } = require('../../middlewares/clientTenancyGuard');
const { requireAdmin } = require('../../middlewares/auth.middleware');

// Apply client tenancy guard across all fabric challan endpoints
router.use(clientTenancyGuard);

router.use((req, res, next) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.on('finish', () => {
      if (res.statusCode < 400) {
        c.invalidateChallanListCache();
      }
    });
  }
  next();
});

// Static and collection routes MUST be registered before parameterized /:id routes
// Get next auto challan number
router.get('/next-no', c.getNextChallanNo);

// Get lot info by lot number (for auto-fill)
router.get('/lot-info/:lotNo', c.getLotInfo);

// Download challan summary report PDF
router.get('/report/pdf', c.downloadChallanSummaryPdf);

// Download bulk fabric challans combined PDF
router.get('/bulk-pdf', c.downloadBulkChallansPdf);
router.post('/bulk-pdf', c.downloadBulkChallansPdf);

// Reset all challans (Admin only)
router.post('/reset-all', requireAdmin, c.resetAllChallans);

// Reconcile and backfill outward transactions (Admin only)
router.post('/reconcile-outward', requireAdmin, c.reconcileChallanOutwards);

// Get all challans (with optional filter query params)
router.get('/', c.getChallans);

// Create a new challan
router.post('/', c.createChallan);

// Get single challan by ID
router.get('/:id', verifyRecordOwnership('FabricChallan', 'partyName'), c.getChallanById);

// Update a challan
router.put('/:id', verifyRecordOwnership('FabricChallan', 'partyName'), c.updateChallan);

// Delete a challan
router.delete('/:id', verifyRecordOwnership('FabricChallan', 'partyName'), c.deleteChallan);

// Download single challan PDF
router.get('/:id/pdf', verifyRecordOwnership('FabricChallan', 'partyName'), c.downloadChallanPdf);

module.exports = router;

