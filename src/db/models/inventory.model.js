const mongoose = require('mongoose');

const inventorySchema = new mongoose.Schema(
  {
    party: {
      type: String,
      required: true,
      trim: true,
    },
    itemName: {
      type: String,
      required: true,
      trim: true,
    },
    size: {
      type: String,
      required: true,
      trim: true,
    },
    currentlyAvailableStock: {
      type: Number,
      required: true,
      default: 0,
    },
    salePrice: {
      type: Number,
      required: true,
      default: 0.0,
    },
    purchasePrice: {
      type: Number,
      required: true,
      default: 0.0,
    },
    qty: {
      type: Number,
      required: true,
      default: 0,
    },
    imageUrl: {
      type: String,
      default: '',
    },
    skuCode: {
      type: String,
      default: '',
    },
    date: {
      type: Date,
      default: Date.now,
    },
    challanNo: {
      type: String,
      default: '',
      trim: true,
    },
    brandCodes: {
      type: [mongoose.Schema.Types.Mixed],
      default: [],
    },
      facility: {
        type: String,
        trim: true,
        default: 'Pankhudi',
      },
      version: {
        type: Number,
        default: 1,
      },
    },
  {
    timestamps: {
      createdAt: 'created_date_time',
      updatedAt: 'modified_date_time',
    },
    collection: 'inventory',
  }
);

inventorySchema.index({ created_date_time: -1 });
inventorySchema.index({ party: 1, created_date_time: -1 });
inventorySchema.index({ skuCode: 1, facility: 1 });
inventorySchema.index({ party: 1, facility: 1, created_date_time: -1 });
inventorySchema.index({ 'brandCodes.code': 1 });
inventorySchema.index({ facility: 1 });

const Inventory = mongoose.model('Inventory', inventorySchema);
module.exports = Inventory;

