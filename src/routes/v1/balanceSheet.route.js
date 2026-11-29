const express = require('express');
const balanceSheetController = require('../../controllers/balanceSheet.controller');

const router = express.Router();

router.get('/', balanceSheetController.getBalanceSheet);
router.put('/config', balanceSheetController.upsertBalanceSheetConfig);
router.get('/pdf', balanceSheetController.downloadBalanceSheetPdf);

module.exports = router;
