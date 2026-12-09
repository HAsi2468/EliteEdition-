const mongoose = require('mongoose');

const purchaseItemSchema = new mongoose.Schema({
  itemName: { type: String, required: true, trim: true },
  description: { type: String, default: '' },
  fabric: { type: String, default: '' },
  fabricName: { type: String, default: '' },
  jobNo: { type: String, default: '' },
  lotNo: { type: String, default: '' },
  partyChallan: { type: String, default: '' },
  ourChallanNo: { type: String, default: '' },
  hsnCode: { type: String, default: '998821' },
  quantity: { type: Number, default: 1 },
  qty: { type: Number, default: 1 },
  unit: { type: String, default: 'Meters' },
  rate: { type: Number, default: 0 },
  unitPrice: { type: Number, default: 0 },
  discountPct: { type: Number, default: 0 },
  discountAmt: { type: Number, default: 0 },
  taxRate: { type: Number, default: 5 },
  taxAmount: { type: Number, default: 0 },
  amount: { type: Number, default: 0 },
  totalAmount: { type: Number, default: 0 }
});

const billingPurchaseSchema = new mongoose.Schema(
  {
    companyEntity: { type: String, default: 'Elite Digital Prints', index: true },
    purchaseNo: { type: String, required: true, trim: true, index: true },
    billNo: { type: String, default: '', trim: true, index: true }, // Vendor Bill / Invoice No (e.g. 2092/26-27)
    purchaseType: { type: String, default: 'inventory', index: true }, // 'inventory' (Inventory Purchase), 'expense' (Expense Purchase), or 'asset' (Asset Purchase)
    entryType: { type: String, enum: ['general', 'contra'], default: 'general', index: true },
    contraDetails: {
      contraMode: { type: String, default: 'party_offset' }, // 'party_offset' (Vendor ↔ Customer Havala) | 'bank_cash' (Bank ↔ Cash)
      debitPartyType: { type: String, default: 'vendor' },
      debitParty: { type: String, default: '' },
      creditPartyType: { type: String, default: 'customer' },
      creditParty: { type: String, default: '' },
      referenceNo: { type: String, default: '' },
      narration: { type: String, default: '' }
    },
    ourChallanNo: { type: String, default: '' },
    date: { type: Date, default: Date.now }, // Goods Inward / Entry Date
    billDate: { type: Date }, // Supplier Tax Invoice Date (can differ from Inward Date)
    financialYear: { type: String, default: '', trim: true },
    dueDate: { type: Date },

    // Vendor / Supplier Details (counterpart to Customer details in Invoice)
    vendor: {
      vendorId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Vendor',
        default: null,
        set: v => (v === '' || !v || !mongoose.Types.ObjectId.isValid(v) ? null : v)
      },
      name: { type: String, default: '' },
      businessName: { type: String, default: '' },
      phone: { type: String, default: '' },
      email: { type: String, default: '' },
      gstin: { type: String, default: '' },
      billingAddress: { type: String, default: '' },
      shippingAddress: { type: String, default: '' },
      pincode: { type: String, default: '' },
      city: { type: String, default: '' },
      state: { type: String, default: 'Gujarat' },
      stateCode: { type: String, default: '24' },
      country: { type: String, default: 'India' }
    },
    vendorName: { type: String, required: true, trim: true, index: true },

    items: [purchaseItemSchema],
    itemName: { type: String, default: '' },
    quantity: { type: Number, default: 0 },
    unit: { type: String, default: 'Meters' },
    rate: { type: mongoose.Schema.Types.Mixed, default: 0 },

    // Financial Calculations (identical to Invoice)
    subtotal: { type: Number, default: 0 },
    subtotalAmount: { type: Number, default: 0 },
    taxableAmount: { type: Number, default: 0 },
    discountType: { type: String, enum: ['percentage', 'flat'], default: 'flat' },
    discountValue: { type: Number, default: 0 },
    discountTotal: { type: Number, default: 0 },

    taxType: { type: String, enum: ['CGST_SGST', 'IGST'], default: 'CGST_SGST' },
    gstRate: { type: Number, default: 0 },
    cgstAmount: { type: Number, default: 0 },
    sgstAmount: { type: Number, default: 0 },
    igstAmount: { type: Number, default: 0 },
    totalTax: { type: Number, default: 0 },
    gstAmount: { type: Number, default: 0 },

    enableRoundOff: { type: Boolean, default: true },
    freightCharges: { type: Number, default: 0 },
    freightTaxRate: { type: Number, default: 0 },
    roundOff: { type: Number, default: 0 },
    totalAmount: { type: Number, default: 0 },
    grandTotal: { type: Number, default: 0 },
    debitNotes: [
      {
        debitNoteNo: { type: String, trim: true },
        date: { type: Date, default: Date.now },
        amount: { type: Number, default: 0 },
        reason: { type: String, default: '' },
        createdBy: { type: String, default: '' }
      }
    ],

    // Optional TDS Deduction (OFF by default)
    enableTds: { type: Boolean, default: false },
    tdsSection: { type: String, default: '194C', trim: true },
    tdsRate: { type: Number, default: 2 },
    tdsAmount: { type: Number, default: 0 },

    paidAmount: { type: Number, default: 0 },
    balanceDue: { type: Number, default: 0 },
    paymentStatus: {
      type: String,
      enum: ['PAID', 'UNPAID', 'PARTIALLY_PAID', 'OVERDUE'],
      default: 'UNPAID'
    },

    notes: { type: String, default: '' },
    terms: { type: String, default: '' },

    // Soft copy (photo or PDF) upload & Admin approval (up to 6 files in R2)
    signedCopy: {
      images: {
        type: [{ type: String }],
        validate: [arr => !arr || arr.length <= 6, 'Maximum 6 files allowed for soft copy'],
        default: []
      },
      status: {
        type: String,
        enum: ['NONE', 'PENDING', 'APPROVED', 'REJECTED'],
        default: 'NONE'
      },
      uploadedAt: { type: Date },
      uploadedBy: { type: String, default: '' },
      uploadedByName: { type: String, default: '' },
      approvedAt: { type: Date },
      approvedBy: { type: String, default: '' },
      approvedByName: { type: String, default: '' },
      rejectionReason: { type: String, default: '' }
    }
  },
  {
    timestamps: true
  }
);

// Index for query optimization
billingPurchaseSchema.index({ companyEntity: 1, date: -1, createdAt: -1 });
billingPurchaseSchema.index({ companyEntity: 1, purchaseType: 1, entryType: 1, date: -1 });
billingPurchaseSchema.index({ 'signedCopy.status': 1 });

// BUG-064 DB Schema Guard: Prevent paidAmount/advance exceeding grandTotal
billingPurchaseSchema.pre('validate', function() {
  if (typeof this.paidAmount === 'number' && typeof this.grandTotal === 'number') {
    if (this.paidAmount > this.grandTotal + 0.01) {
      throw new Error(`Advance/paid amount rejected: paidAmount (${this.paidAmount}) cannot exceed grandTotal (${this.grandTotal})`);
    }
  }
});

const BillingPurchase = mongoose.model('BillingPurchase', billingPurchaseSchema);

module.exports = BillingPurchase;
