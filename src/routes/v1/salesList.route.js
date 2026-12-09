const express = require('express');
const {
  getSalseList,
  saveCsvData,
  dropTable,
} = require('../../controllers/salesList.controller');
const salesReportController = require('../../controllers/salesReport.controller');
const { requireAdmin } = require('../../middlewares/auth.middleware');

const router = express.Router();
router.route('/getData').get(getSalseList);
router.route('/save').post(requireAdmin, saveCsvData);
router.route('/drop').delete(requireAdmin, dropTable);

router.get('/report/pdf', (req, res) => {
  if (req.query.type === 'brand') {
    return salesReportController.downloadBrandReportPdf(req, res);
  }
  if (req.query.type === 'brand-hourly') {
    return salesReportController.downloadBrandReportHourWisePdf(req, res);
  }
  if (req.query.type === 'returns-analysis') {
    return salesReportController.downloadReturnsBrandReportPdf(req, res);
  }
  if (req.query.type === 'sales-returns-ratio') {
    return salesReportController.downloadSalesReturnsRatioPdf(req, res);
  }
  return salesReportController.downloadSalesReportPdf(req, res);
});

module.exports = router;
