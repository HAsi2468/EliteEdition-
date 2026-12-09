const express = require('express');
const productsController = require('../../controllers/products.controller');
const { getSalseList } = require('../../controllers/salesList.controller');
const { requireAdmin } = require('../../middlewares/auth.middleware');
const catchAsync = require('../../utils/catchAsync');

const router = express.Router();

router.delete('/clear-sales', requireAdmin, catchAsync(async (req, res) => {
  const db = require('../../db/models');
  await db.SaleOrder.deleteMany({});
  res.json({ success: true, message: 'SaleOrder collection cleared.' });
}));

router.route('/')
  .get(productsController.getAllProductsList)
  .post(productsController.createProduct);
router.route('/list').get(productsController.getAllProductsList);
router.route('/get_orders').get(getSalseList);
router.route('/lookup-uniware-sku').get(productsController.lookupUniwareSku);
router.route('/fetchFromAPIS').get(productsController.fetchFromAPIS);
router.route('/get_sku_details').get(productsController.searchBySku);
router.route('/report').get(productsController.fetchSalesReport);
router.route('/brandReport').get(productsController.fetchBrandReport);
router.route('/brandReportHourWise').get(productsController.fetchBrandReportHourWise);

router.route('/fetchMissingProduct')
  .get(productsController.fetchMissingProduct)
  .post(productsController.fetchMissingProduct);

router.route('/instantSyncFromSaleOrders')
  .get(productsController.instantSyncFromSaleOrders)
  .post(productsController.instantSyncFromSaleOrders);

router.route('/reset-and-sync-uniware-skus')
  .get(productsController.resetAndSyncUniwareSkus)
  .post(productsController.resetAndSyncUniwareSkus);

router.route('/sync-catalog-images')
  .get(productsController.triggerCatalogImageSync)
  .post(productsController.triggerCatalogImageSync);

router.route('/:id')
  .put(productsController.updateProduct)
  .delete(productsController.deleteProduct);

router.route('/delete').delete(requireAdmin, catchAsync(productsController.deletaAllProduct));
router.get('/reimportCsv', requireAdmin, catchAsync(productsController.reimportCsv));

module.exports = router;
