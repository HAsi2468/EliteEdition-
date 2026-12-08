const mongoose = require('mongoose');

const billingCustomerSchema = new mongoose.Schema(
  {
    companyEntity: { type: String, default: 'Elite Online', index: true },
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
    country: { type: String, default: 'India' },
    taxTreatment: { type: String, default: 'Registered B2B', trim: true },
    openingBalance: { type: Number, default: 0 }
  },
  {
    timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' }
  }
);

billingCustomerSchema.index({ companyEntity: 1, name: 1 });

module.exports = mongoose.model('BillingCustomer', billingCustomerSchema);
