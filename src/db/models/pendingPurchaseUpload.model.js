const mongoose = require('mongoose');

const pendingPurchaseUploadSchema = new mongoose.Schema(
  {
    roomId: { type: mongoose.Schema.Types.ObjectId, ref: 'ChatRoom', required: true, index: true },
    messageId: { type: mongoose.Schema.Types.ObjectId, ref: 'ChatMessage', required: true, unique: true },
    attachmentUrl: { type: String, required: true, trim: true },
    fileName: { type: String, default: 'bill', trim: true },
    vendorGstin: { type: String, default: '', trim: true, uppercase: true, index: true },
    vendorGstins: { type: [String], default: [] },
    vendorNameHint: { type: String, default: '', trim: true },
    buyerEntity: { type: String, default: '', trim: true },
    billNo: { type: String, default: '', trim: true, index: true },
    dateIso: { type: String, default: '', trim: true },
    amount: { type: Number, default: 0 },
    sigCheckReason: { type: String, default: '' },
    uploadedBy: { type: String, default: '' },
    uploadedByName: { type: String, default: 'Staff User' },
    status: {
      type: String,
      enum: ['WAITING', 'MATCHED', 'EXPIRED'],
      default: 'WAITING',
      index: true,
    },
    matchedPurchaseId: { type: mongoose.Schema.Types.ObjectId, ref: 'BillingPurchase', default: null },
    matchedAt: { type: Date, default: null },
    expiresAt: {
      type: Date,
      default: () => new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      index: { expireAfterSeconds: 0 },
    },
  },
  { timestamps: true, collection: 'pending_purchase_uploads' }
);

pendingPurchaseUploadSchema.index({ status: 1, createdAt: -1 });

module.exports = mongoose.model('PendingPurchaseUpload', pendingPurchaseUploadSchema);
