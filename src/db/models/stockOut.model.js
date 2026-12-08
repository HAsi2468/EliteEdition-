const mongoose = require('mongoose');

const stockOutSchema = new mongoose.Schema(
  {
    skuCode: {
      type: String,
      required: true,
      trim: true,
    },
    party: {
      type: String,
      required: true,
    },
    qtyOut: {
      type: Number,
      required: true,
      default: 1,
    },
    facility: {
      type: String,
      trim: true,
      default: 'Pankhudi',
    },
    challanNo: {
      type: String,
      trim: true,
      default: '',
    },
    companyEntity: {
      type: String,
      trim: true,
      default: 'Elite Online',
      index: true,
    },
    notes: {
      type: String,
      trim: true,
      default: '',
    },
    date: {
      type: Date,
      default: Date.now,
    },
  },
  {
    timestamps: {
      createdAt: 'created_date_time',
      updatedAt: 'modified_date_time',
    },
    collection: 'stockouts',
  }
);

stockOutSchema.index({ created_date_time: -1 });
stockOutSchema.index({ facility: 1, created_date_time: -1 });
stockOutSchema.index({ skuCode: 1, created_date_time: -1 });

const StockOut = mongoose.model('StockOut', stockOutSchema);
module.exports = StockOut;
