const mongoose = require('mongoose');

const companyExperienceSchema = new mongoose.Schema(
  {
    companyName: {
      type: String,
      required: true,
      trim: true,
    },
    years: {
      type: Number,
      min: 0,
      default: 0,
    },
  },
  { _id: false }
);

const employeeSchema = new mongoose.Schema(
  {
    // 1. Application & Account Info
    employeeCode: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true,
    },
    imageUrl: {
      type: String,
      default: '',
      trim: true,
    },
    positionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Position',
      default: null,
    },
    applicationDate: {
      type: Date,
      default: Date.now,
    },
    pinHash: {
      type: String,
      default: '',
      select: false,
    },
    mustChangePin: {
      type: Boolean,
      default: true,
    },
    pinFailedAttempts: {
      type: Number,
      default: 0,
      select: false,
    },
    pinLockedUntil: {
      type: Date,
      default: null,
      select: false,
    },
    isActive: {
      type: Boolean,
      default: true,
    },

    // ERP Linking & Onboarding Review Workflow
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    connectionId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
    },
    allowedCompanies: {
      type: [String],
      default: [],
    },
    onboardingStatus: {
      type: String,
      enum: ['pending_submission', 'submitted', 'approved', 'rejected'],
      default: 'pending_submission',
    },
    submittedAt: {
      type: Date,
      default: null,
    },
    reviewedAt: {
      type: Date,
      default: null,
    },
    reviewedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    reviewNote: {
      type: String,
      default: '',
      trim: true,
    },
    sessionRevokedAt: {
      type: Date,
      default: null,
    },

    // 2. Reference Details
    referencePerson: {
      name: { type: String, default: '', trim: true },
      contactNumber: { type: String, default: '', trim: true },
      relation: { type: String, default: '', trim: true },
    },

    // 3. Personal Details
    surname: {
      type: String,
      default: '',
      trim: true,
    },
    firstName: {
      type: String,
      default: '',
      trim: true,
    },
    parentsName: {
      type: String,
      default: '',
      trim: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
    },
    dob: {
      type: Date,
      default: null,
    },
    age: {
      type: Number,
      min: 18,
      default: null,
    },
    languagesKnown: {
      type: String,
      default: '',
      trim: true,
    },
    permanentAddress: {
      type: String,
      default: '',
      trim: true,
    },
    contactNumber: {
      type: String,
      default: '',
      trim: true,
    },
    homeContactNumber: {
      type: String,
      default: '',
      trim: true,
    },
    maritalStatus: {
      type: String,
      enum: ['yes', 'no', ''],
      default: '',
    },
    familyMembersCount: {
      type: Number,
      min: 0,
      default: null,
    },

    // 4. Identity & Bank Details
    aadharNumber: {
      type: String,
      default: '',
      trim: true,
    },
    panNumber: {
      type: String,
      default: '',
      uppercase: true,
      trim: true,
    },
    bankDetails: {
      accountHolderName: { type: String, default: '', trim: true },
      bankName: { type: String, default: '', trim: true },
      accountNumber: { type: String, default: '', trim: true },
      ifscCode: { type: String, default: '', uppercase: true, trim: true },
      branchName: { type: String, default: '', trim: true },
      upiId: { type: String, default: '', trim: true },
    },

    // 5. Documents Copy Uploaded
    documents: {
      aadharCard: { type: Boolean, default: false },
      panCard: { type: Boolean, default: false },
      chequePhoto: { type: Boolean, default: false },
      twoPhotos: { type: Boolean, default: false },
    },
    documentImages: {
      aadharCard: { type: String, default: '', trim: true },
      panCard: { type: String, default: '', trim: true },
      chequePhoto: { type: String, default: '', trim: true },
      photo1: { type: String, default: '', trim: true },
      photo2: { type: String, default: '', trim: true },
    },

    // 6. Work Experience
    experience: {
      totalYears: { type: Number, min: 0, default: 0 },
      companies: {
        type: [companyExperienceSchema],
        default: [],
      },
    },
  },
  {
    timestamps: true,
    collection: 'employee',
  }
);

// Unique mobile number only when non-empty (supports migrated legacy ERP users without phone yet)
employeeSchema.index(
  { contactNumber: 1 },
  {
    unique: true,
    partialFilterExpression: { contactNumber: { $type: 'string', $gt: '' } },
  }
);
employeeSchema.index({ userId: 1 }, { sparse: true });
employeeSchema.index({ onboardingStatus: 1, isActive: 1, createdAt: -1 });
employeeSchema.index({ positionId: 1 });

const Employee = mongoose.model('Employee', employeeSchema, 'employee');
module.exports = Employee;
