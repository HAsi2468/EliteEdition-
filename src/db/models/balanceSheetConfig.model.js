const mongoose = require('mongoose');

const lineItemSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    category: { type: String, default: '', trim: true },
    amount: { type: Number, default: 0 },
    depreciation: { type: Number, default: 0 },
    notes: { type: String, default: '', trim: true },
  },
  { _id: true }
);

const balanceSheetConfigSchema = new mongoose.Schema(
  {
    companyEntity: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      index: true,
    },
    companyName: { type: String, required: true, trim: true },
    financialYear: {
      type: String,
      required: true,
      trim: true, // e.g. '2026-27'
      index: true,
    },
    // Capital & Reserves
    openingCapital: { type: Number, default: 0 },
    retainedEarnings: { type: Number, default: 0 },
    drawings: { type: Number, default: 0 },

    // Stock Valuation
    openingStock: { type: Number, default: 0 },
    closingStock: { type: Number, default: 0 },

    // Cash & Bank
    openingCash: { type: Number, default: 0 },
    openingBank: { type: Number, default: 0 },
    useManualCashBank: { type: Boolean, default: false },
    manualClosingCash: { type: Number, default: 0 },
    manualClosingBank: { type: Number, default: 0 },

    // Registers
    fixedAssets: { type: [lineItemSchema], default: [] },
    investments: { type: [lineItemSchema], default: [] },
    securedLoans: { type: [lineItemSchema], default: [] },
    unsecuredLoans: { type: [lineItemSchema], default: [] },
    otherCurrentAssets: { type: [lineItemSchema], default: [] },
    otherCurrentLiabilities: { type: [lineItemSchema], default: [] },

    notes: { type: String, default: '', trim: true },
    updatedBy: { type: String, default: '', trim: true },
  },
  {
    timestamps: true,
    collection: 'balance_sheet_configs',
  }
);

balanceSheetConfigSchema.index({ companyEntity: 1, financialYear: 1 }, { unique: true });

const BalanceSheetConfig = mongoose.model('BalanceSheetConfig', balanceSheetConfigSchema);
module.exports = BalanceSheetConfig;
