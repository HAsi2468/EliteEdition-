const mongoose = require('mongoose');

const billingVendorSchema = new mongoose.Schema(
  {
    companyEntity: { type: String, default: 'Elite Digital Prints', index: true },
    name: { type: String, required: true, trim: true },
    businessName: { type: String, default: '', trim: true },
    phone: { type: String, default: '', trim: true },
    email: { type: String, default: '', trim: true },
    gstin: { type: String, default: '', trim: true },
    billingAddress: { type: String, default: '', trim: true },
    shippingAddress: { type: String, default: '', trim: true },
    pincode: { type: String, default: '', trim: true },
    city: { type: String, default: '', trim: true },
    state: { type: String, default: 'Gujarat', trim: true },
    stateCode: { type: String, default: '24', trim: true },
    country: { type: String, default: 'India', trim: true },
    openingBalance: { type: Number, default: 0 },
    taxTreatment: { type: String, default: 'Registered B2B', trim: true },
    vendorType: { type: String, default: 'Fabric', trim: true }
  },
  {
    timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' }
  }
);

billingVendorSchema.index({ companyEntity: 1, name: 1 });

module.exports = mongoose.model('BillingVendor', billingVendorSchema);
