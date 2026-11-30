const express = require('express');
const billingController = require('../../controllers/billing.controller');

const router = express.Router();

// Dashboard Stats
router.get('/dashboard-stats', billingController.getBillingDashboardStats);

// Invoices CRUD & Payment
router.get('/invoices', billingController.getInvoices);
router.get('/invoices/next-no', billingController.getNextInvoiceNo);
router.get('/invoices/:id', billingController.getInvoiceById);
router.post('/invoices', billingController.createInvoice);
router.post('/merge-challans', billingController.mergeChallans);
router.put('/invoices/:id', billingController.updateInvoice);
router.delete('/invoices/:id', billingController.deleteInvoice);
router.post('/invoices/:id/payment', billingController.recordPayment);
router.get('/invoices-bulk-pdf', billingController.downloadBulkInvoicesPdf);
router.post('/invoices-bulk-pdf', billingController.downloadBulkInvoicesPdf);
router.get('/invoices/:id/pdf', billingController.downloadInvoicePdf);
router.post('/ledger-pdf', billingController.downloadLedgerPdf);
router.get('/invoices/:id/html', billingController.getInvoiceHtml);

// Reports & GST Compliance
router.get('/reports/gstr1-table12', billingController.getGstr1Table12Summary);

// Customers CRUD
router.get('/customers', billingController.getCustomers);
router.post('/customers', billingController.createCustomer);
router.put('/customers/:id', billingController.updateCustomer);
router.delete('/customers/:id', billingController.deleteCustomer);

// Vendors CRUD
router.get('/vendors', billingController.getVendors);
router.post('/vendors', billingController.createVendor);
router.put('/vendors/:id', billingController.updateVendor);
router.delete('/vendors/:id', billingController.deleteVendor);

// Items CRUD
router.get('/items', billingController.getItems);
router.post('/items', billingController.createItem);
router.put('/items/:id', billingController.updateItem);
router.delete('/items/:id', billingController.deleteItem);

// Company Settings CRUD
router.get('/company-settings', billingController.getCompanySettings);
router.put('/company-settings', billingController.updateCompanySettings);

// Free Indian Postal PIN Code & Location Lookup (City, State, Country, GST Code)
router.get('/lookup-pincode', billingController.lookupPincode);
router.get('/lookup-pincode/:pincode', billingController.lookupPincode);
router.get('/lookup-location', billingController.lookupLocation);

// Purchases CRUD
router.get('/purchases', billingController.getPurchases);
router.get('/purchases/next-no', billingController.getNextPurchaseNo);
router.post('/purchases', billingController.createPurchase);
router.post('/purchases/bulk-sync', billingController.bulkSyncPurchases);
router.put('/purchases/:id', billingController.updatePurchase);
router.delete('/purchases/:id', billingController.deletePurchase);

module.exports = router;
