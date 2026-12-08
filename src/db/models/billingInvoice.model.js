const mongoose = require('mongoose');

const invoiceItemSchema = new mongoose.Schema({
  itemName: { type: String, required: true },
  description: { type: String, default: '' },
  fabric: { type: String, default: '' },
  fabricName: { type: String, default: '' },
  jobNo: { type: String, default: '' },
  lotNo: { type: String, default: '' },
  partyChallan: { type: String, default: '' },
  ourChallanNo: { type: String, default: '' },
  challanId: { type: String, default: '' },
  isLocked: { type: Boolean, default: false },
  imageUrl: { type: String, default: '' },
  hsnCode: { type: String, default: '998821' },
  qty: { type: Number, required: true, default: 1 },
  unit: { type: String, default: 'Meters' },
  unitPrice: { type: Number, required: true, default: 0 },
  effectivePrice: { type: Number, default: 0 },
  butterPaper: { type: Boolean, default: false },
  discountPct: { type: Number, default: 0 },
  discountAmt: { type: Number, default: 0 },
  taxableAmount: { type: Number, default: 0 },
  taxRate: { type: Number, default: 18 }, // GST %
  taxAmount: { type: Number, default: 0 },
  totalAmount: { type: Number, required: true, default: 0 }
});

const billingInvoiceSchema = new mongoose.Schema(
  {
    companyEntity: { type: String, default: 'Elite Online', index: true },
    invoiceNo: { type: String, required: true },
    invoicePrefix: { type: String, default: 'EDP-INV-' },
    invoiceSuffix: { type: String, default: '' },
    invoiceSeq: { type: Number, required: true },
    ourChallanNo: { type: String, default: '' },
    deliveryBy: { type: String, default: '' },
    linkedChallanIds: [{ type: String }],
    linkedChallanNos: [{ type: String }],
    invoiceStatus: { type: String, enum: ['DRAFT', 'FINAL', 'CANCELLED'], default: 'FINAL' },
    invoiceDate: { type: Date, default: Date.now },
    dueDate: { type: Date },

    // Customer / Client Details
    customer: {
      customerId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'BillingCustomer',
        default: null,
        required: false,
        set: v => (v === '' || !v || !mongoose.Types.ObjectId.isValid(v) ? null : v)
      },
      name: { type: String, required: true },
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

    // Line Items
    items: [invoiceItemSchema],

    // Features
    isButterPaperUsed: { type: Boolean, default: false },
    enableRoundOff: { type: Boolean, default: true },

    // Calculations
    subtotal: { type: Number, required: true, default: 0 },
    discountType: { type: String, enum: ['percentage', 'flat'], default: 'flat' },
    discountValue: { type: Number, default: 0 },
    discountTotal: { type: Number, default: 0 },

    // Tax Details
    taxType: { type: String, enum: ['CGST_SGST', 'IGST'], default: 'CGST_SGST' },
    cgstAmount: { type: Number, default: 0 },
    sgstAmount: { type: Number, default: 0 },
    igstAmount: { type: Number, default: 0 },
    totalTax: { type: Number, default: 0 },

    // Round Off & Financial Totals
    roundOff: { type: Number, default: 0 },
    grandTotal: { type: Number, required: true, default: 0 },

    // TDS (Tax Deducted at Source) Details
    enableTds: { type: Boolean, default: false },
    tdsSection: { type: String, default: '194C' },
    tdsRate: { type: Number, default: 0 },
    tdsAmount: { type: Number, default: 0 },

    paidAmount: { type: Number, default: 0 },
    balanceDue: { type: Number, default: 0 },

    // Status
    paymentStatus: {
      type: String,
      enum: ['PAID', 'UNPAID', 'PARTIALLY_PAID', 'OVERDUE'],
      default: 'UNPAID'
    },
    paymentMethod: { type: String, default: 'UPI / Bank Transfer' },
    paymentHistory: [
      {
        date: { type: Date, default: Date.now },
        amount: { type: Number, required: true },
        method: { type: String, default: 'Bank Transfer' },
        referenceNo: { type: String, default: '' },
        notes: { type: String, default: '' }
      }
    ],

    // Notes & Terms
    notes: { type: String, default: 'Thank you for doing business with Elite Digital Prints!' },
    terms: { type: String, default: 'Payment due within 15 days from invoice date. Subject to Surat jurisdiction.' },

    // Signed physical copy upload & verification (up to 6 images in R2)
    signedCopy: {
      images: {
        type: [{ type: String }],
        validate: [arr => !arr || arr.length <= 6, 'Maximum 6 images allowed for signed copy'],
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
    },

    // Audit Trail
    createdBy: { type: String, default: 'Admin', trim: true },
    version: { type: Number, default: 1 }
  },
  {
    timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' }
  }
);

// ── Indexes for query optimization & idempotency ──
// Business key idempotency: prevent duplicate invoices per company
billingInvoiceSchema.index({ companyEntity: 1, invoiceNo: 1 }, { unique: true });
// Company-scoped query, sort & stats indexes
billingInvoiceSchema.index({ companyEntity: 1, invoiceSeq: -1, created_at: -1 });
billingInvoiceSchema.index({ companyEntity: 1, paymentStatus: 1 });
billingInvoiceSchema.index({ companyEntity: 1, invoiceDate: -1 });
billingInvoiceSchema.index({ companyEntity: 1, 'customer.name': 1 });
// Date-sorted invoice listing
billingInvoiceSchema.index({ invoiceDate: -1 });
// Filter by PAID/UNPAID
billingInvoiceSchema.index({ paymentStatus: 1 });
// Customer lookup on invoices
billingInvoiceSchema.index({ 'customer.name': 1 });
// Auto-increment sequence lookup
billingInvoiceSchema.index({ invoiceSeq: -1 });
// Signed copy approval status index
billingInvoiceSchema.index({ 'signedCopy.status': 1 });

// BUG-063 DB Schema Guard: Prevent paidAmount exceeding grandTotal
billingInvoiceSchema.pre('validate', function() {
  if (typeof this.paidAmount === 'number' && typeof this.grandTotal === 'number') {
    if (this.paidAmount > this.grandTotal + 0.01) {
      throw new Error(`Overpayment rejected: paidAmount (${this.paidAmount}) cannot exceed grandTotal (${this.grandTotal})`);
    }
  }
});

module.exports = mongoose.model('BillingInvoice', billingInvoiceSchema);
