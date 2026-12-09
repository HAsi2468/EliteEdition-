
const crypto = require('crypto');
const mongoose = require('mongoose');
const config = require('../../config/config');
const logger = require('../../config/logger');

// Mongoose connection
mongoose.connection.on('connecting', () => {
  logger.info('Mongoose connecting to MongoDB...');
});
mongoose.connection.on('connected', () => {
  logger.info('Mongoose successfully connected to MongoDB');
});
mongoose.connection.on('error', (error) => {
  logger.error('Mongoose connection error: %o', error);
});
mongoose.connection.on('disconnected', () => {
  logger.warn('Mongoose disconnected from MongoDB');
});

mongoose.connect(config.mongoose.url, {
  serverSelectionTimeoutMS: 5000, // Fail fast if Atlas is unreachable
  maxPoolSize: 75,                // 75 per worker x 2 PM2 workers = 150 pooled connections
  minPoolSize: 15,                // Pre-warmed standby connections per worker
  maxIdleTimeMS: 30000,           // Close connections idle for >30s to prevent Atlas connection exhaustion
  socketTimeoutMS: 45000,         // Prevent socket hangs during long queries
  connectTimeoutMS: 10000,
})
  .catch((error) => {
    logger.error('Connect to mongodb error on initial connection:', error);
  });

const realtimePlugin = require('../plugins/realtimePlugin');
mongoose.plugin(realtimePlugin);

const db = {
  user: require('./user.model'),
  User: require('./user.model'),
  Employee: require('./employee.model'),
  Position: require('./position.model'),
  Product: require('./product.model'),
  InventoryProduct: require('./inventoryProduct.model'),
  SaleOrder: require('./saleOrder.model'),
  SalesList: require('./salesList.model'),
  Inventory: require('./inventory.model'),
  Vendor: require('./vendor.model'),
  FabricVendor: require('./fabricVendor.model'),
  Party: require('./party.model'),
  StockOut: require('./stockOut.model'),
  JobCard: require('./jobCard.model'),
  GarmentJobCard: require('./garmentJobCard.model'),
  StitchingChallan: require('./stitchingChallan.model'),
  JobChallan: require('./jobChallan.model'),
  JobPrintLog: require('./jobPrintLog.model'),
  JobFusingLog: require('./jobFusingLog.model'),
  Design: require('./design.model'),
  MyntraConfig: require('./myntraConfig.model'),
  ReturnRecord: require('./returnRecord.model'),
  PrintConfig: require('./printConfig.model'),
  StitchingConfig: require('./stitchingConfig.model'),
  RawMaterialTransaction: require('./rawMaterialTransaction.model'),
  BillingInvoice: require('./billingInvoice.model'),
  BillingPurchase: require('./billingPurchase.model'),
  BillingCustomer: require('./billingCustomer.model'),
  BillingVendor: require('./billingVendor.model'),
  BillingItem: require('./billingItem.model'),
  DeliveryChallan: require('./deliveryChallan.model'),
  FabricChallan: require('./fabricChallan.model'),
  Fabric: require('./fabricTransaction.model'),
  FabricTransaction: require('./fabricTransaction.model'),
  FabricStockAdjustment: require('./fabricStockAdjustment.model'),
  Complaint: require('./complaint.model'),
  Expense: require('./expense.model'),
  LedgerSettings: require('./ledgerSettings.model'),
  BalanceSheetConfig: require('./balanceSheetConfig.model'),
  AuditLog: require('./auditLog.model'),
  ChatRoom: require('./chat.model').ChatRoom,
  ChatMessage: require('./chat.model').ChatMessage,
  Task: require('./task.model').Task,
  OrderActivityLog: require('./orderActivityLog.model'),
  Client: require('./client.model'),
  MonthlyCosting: require('./monthlyCosting.model'),
  DesignerTask: require('./designerTask.model'),
  Facility: require('./facility.model'),
  InfrastructureBill: require('./infrastructureBill.model'),
  WhiteFabricLog: require('./whiteFabricLog.model'),
  CustomerProfile: require('./customerProfile.model'),
  Lead: require('./lead.model'),
  PushSubscription: require('./pushSubscription.model'),
  ChangeApprovalRequest: require('./changeApprovalRequest.model'),
  CompanyApprovalPolicy: require('./companyApprovalPolicy.model'),
  FreightBill: require('./freightBill.model'),
  DocumentTemplate: require('./documentTemplate.model'),
  DocumentPrintLog: require('./documentPrintLog.model'),
  CourierManifest: require('./courierManifest.model'),
  ScanLog: require('./scanLog.model'),
  // ── AI Copilot Persistence ──
  AIChatConversation: require('./aiChatConversation.model').AIChatConversation,
  PendingAction: require('./pendingAction.model').PendingAction,
  mongoose,
};

module.exports = db;
