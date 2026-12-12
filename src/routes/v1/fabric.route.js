const express = require('express');
const router = express.Router();
const fabricController = require('../../controllers/fabric.controller');
const redisIdempotencyMiddleware = require('../../middlewares/redisIdempotency.middleware');

router.use((req, res, next) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.on('finish', () => {
      if (res.statusCode < 400) {
        fabricController.invalidateFabricReadCache();
      }
    });
  }
  next();
});

// Create new INWARD transaction
router.post('/inward', fabricController.createInward);

// Create new OUTWARD transaction
router.post('/outward', fabricController.createOutward);

// Import stock ledger data from CSV (JSON array)
router.post('/import-stock', fabricController.importStock);

// Get all transactions
router.get('/transactions', fabricController.getTransactions);

// Get stock overview grouped by fabric quality
router.get('/', fabricController.getStockOverview);
router.get('/stock', fabricController.getStockOverview);

// Get lot stock
router.get('/lot-stock', fabricController.getLotStock);

// Get lot-wise full ledger
router.get('/lot-ledger', fabricController.getLotLedger);

// Download fabric ledger PDF
router.get('/report/pdf', fabricController.downloadLedgerPdf);

// Fabric Inward/Outward/Lotwise Reports
router.get('/report/inward-data', fabricController.getFabricInwardReportData);
router.get('/report/outward-data', fabricController.getFabricOutwardReportData);
router.get('/report/lotwise-data', fabricController.getFabricLotWiseReportData);
router.get('/report/inward-pdf', fabricController.downloadFabricInwardPdf);
router.get('/report/outward-pdf', fabricController.downloadFabricOutwardPdf);
router.get('/report/lotwise-pdf', fabricController.downloadFabricLotWisePdf);
router.get('/report/lot-statement-pdf/:lotNo', fabricController.downloadSingleLotStatementPdf);
router.get('/report/combined-pdf', fabricController.downloadFabricCombinedReportPdf);

// Get stock grouped by fabricQuality + panna
router.get('/stock-panna', fabricController.getStockByPanna);

// Get fabric requirement from in-progress job cards
router.get('/requirement', fabricController.getFabricRequirement);

// Stock Adjustment / Return routes
router.post('/stock-adjustment', fabricController.createStockAdjustment);
router.put('/stock-adjustment/:id', fabricController.updateStockAdjustment);
router.get('/stock-adjustment', fabricController.getStockAdjustments);
router.get('/stock-adjustment/:id', fabricController.getStockAdjustmentById);
router.delete('/stock-adjustment/:id', fabricController.deleteStockAdjustment);
router.get('/stock-adjustment/:id/pdf', fabricController.downloadStockAdjustmentPdf);

// Lot Transfer routes
router.post('/lot-transfer', fabricController.createLotTransfer);
router.post('/auto-lot-transfer', fabricController.autoLotTransfer);
router.get('/lot-transfer', fabricController.getLotTransfers);
router.delete('/lot-transfer/:refId', fabricController.deleteLotTransfer);

// White Fabric QA inspection routes
router.get('/white-qa-logs', fabricController.getWhiteFabricLogs);
router.post('/white-qa-logs', redisIdempotencyMiddleware({ action: 'WHITE_FABRIC_QA' }), fabricController.createWhiteFabricLog);
router.delete('/white-qa-logs/:id', fabricController.deleteWhiteFabricLog);

// Update a transaction by ID
router.put('/:id', fabricController.updateTransaction);

// Delete a transaction by ID
router.delete('/:id', fabricController.deleteTransaction);

module.exports = router;
