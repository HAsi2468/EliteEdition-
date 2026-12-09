const mongoose = require('mongoose');

const designSchema = new mongoose.Schema(
  {
    designName:     { type: String, required: true, trim: true },  // e.g. ED1, ED2
    designerName:   { type: String, default: '', trim: true },
    colourMatching: { type: String, default: '', trim: true },
    fabricName:     { type: String, default: '', trim: true },
    fusingTemp:     { type: String, default: '', trim: true },
    speed:          { type: String, default: '', trim: true },
    machineProfiles:{ type: Map, of: String, default: {} },
    colors:         { type: String, default: '', trim: true },
    panna:          { type: String, default: '', trim: true },
    pass:           { type: String, default: '', trim: true },
    category:       { type: String, default: '', trim: true },   // e.g. "SUIT", "DUPATTA"
    department:     { type: String, default: 'digital_print', trim: true },
    imageUrl:       { type: String, default: '', trim: true },   // Main design image
    imageUrl2:      { type: String, default: '', trim: true },   // Optional second image
    paperType:      { type: String, default: '', trim: true },
    notes:          { type: String, default: '', trim: true },
    status:         { type: String, default: 'Active', enum: ['Active', 'Inactive'] },
    parties:        { type: [String], default: [] },
    partySkuId:     { type: String, default: '', trim: true },
    sizeSalesRates: {
      xs_34:  { type: Number, default: 0 },
      s_36:   { type: Number, default: 0 },
      m_38:   { type: Number, default: 0 },
      l_40:   { type: Number, default: 0 },
      xl_42:  { type: Number, default: 0 },
      xl2_44: { type: Number, default: 0 },
      xl3_46: { type: Number, default: 0 },
      xl4_48: { type: Number, default: 0 },
      xl5_50: { type: Number, default: 0 },
      xl6_52: { type: Number, default: 0 }
    },
    
    // 100 Pcs Standards for auto-calculations
    top100:         { type: Number, default: 0 },
    sleeve100:      { type: Number, default: 0 },
    bottom100:      { type: Number, default: 0 },
    dupatta100:     { type: Number, default: 0 },
    cut100:         { type: Number, default: 0 },
    totalMtr100:    { type: Number, default: 0 },
    setCopy100:     { type: Number, default: 0 },
  },
  {
    timestamps: {
      createdAt: 'created_date_time',
      updatedAt: 'modified_date_time',
    },
    collection: 'designs',
  }
);

// Case-insensitive unique index on designName
designSchema.index({ designName: 1 }, { unique: true, collation: { locale: 'en', strength: 2 } });
designSchema.index({ parties: 1 });
designSchema.index({ department: 1, status: 1, created_date_time: -1 });
designSchema.index({ companyEntity: 1, category: 1 });
designSchema.index({ designNo: 1 });

const Design = mongoose.model('Design', designSchema);
module.exports = Design;
