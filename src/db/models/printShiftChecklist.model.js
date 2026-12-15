const mongoose = require('mongoose');

const meterReadingSchema = new mongoose.Schema(
  {
    startKwh: { type: Number, default: null },
    startPhotoUrl: { type: String, default: '', trim: true },
    endKwh: { type: Number, default: null },
    endPhotoUrl: { type: String, default: '', trim: true },
    unitsUsed: { type: Number, default: 0 },
  },
  { _id: false }
);

const paperGradeSchema = new mongoose.Schema(
  {
    aPlusPlus: { type: String, default: '', trim: true },
    aPlus: { type: String, default: '', trim: true },
    a: { type: String, default: '', trim: true },
  },
  { _id: false }
);

const cmykValueSchema = new mongoose.Schema(
  {
    c: { type: String, default: '', trim: true },
    m: { type: String, default: '', trim: true },
    y: { type: String, default: '', trim: true },
    k: { type: String, default: '', trim: true },
  },
  { _id: false }
);

const productionRowSchema = new mongoose.Schema(
  {
    jobNo: { type: String, default: '', trim: true },
    totalMtr: { type: Number, default: 0 },
    party: { type: String, default: '', trim: true },
    pass: { type: String, default: '', trim: true },
  },
  { _id: false }
);

const printShiftChecklistSchema = new mongoose.Schema(
  {
    date: { type: String, required: true, trim: true }, // YYYY-MM-DD
    dayOfWeek: { type: String, default: '', trim: true },
    shift: { type: String, enum: ['Morning', 'Night'], required: true },
    operatorName: { type: String, default: '', trim: true },
    startTime: { type: String, default: '', trim: true },
    endTime: { type: String, default: '', trim: true },
    stage: {
      type: String,
      enum: ['draft', 'start_submitted', 'completed'],
      default: 'draft',
    },

    // Main Power & Utilities (Checkbox -> Toggle Switches)
    mainSwitch: {
      grando: { type: Boolean, default: false },
      printdot: { type: Boolean, default: false },
    },
    machine1Power: {
      ups: { type: Boolean, default: false },
      h1: { type: Boolean, default: false },
      h2: { type: Boolean, default: false },
    },
    machine2Power: {
      ups: { type: Boolean, default: false },
      h1: { type: Boolean, default: false },
      h2: { type: Boolean, default: false },
    },
    utilities: {
      airCompressor: { type: Boolean, default: false },
      ac1: { type: Boolean, default: false },
      ac2: { type: Boolean, default: false },
    },

    // Machine 1: GRANDO
    grandoChecks: {
      inkTubeClip: { type: Boolean, default: false },
      headClean: { type: Boolean, default: false },
      testPrint: { type: Boolean, default: false },
      testPrintPhotoUrl: { type: String, default: '', trim: true },
      hiter1: { type: Boolean, default: false },
      deperClean: { type: Boolean, default: false },
      hiter2: { type: Boolean, default: false },
    },

    // Machine 2: PRINTDOT
    printdotChecks: {
      wastageClipOpen: { type: Boolean, default: false },
      testPrint: { type: Boolean, default: false },
      testPrintPhotoUrl: { type: String, default: '', trim: true },
      negativePressure: { type: String, default: '', trim: true },
      negativePressurePhotoUrl: { type: String, default: '', trim: true },
      hiter: { type: Boolean, default: false },
      hiterFan: { type: Boolean, default: false },
      westInkDiba: { type: Boolean, default: false },
      inkLock: {
        c: { type: Boolean, default: false },
        m: { type: Boolean, default: false },
        y: { type: Boolean, default: false },
        k: { type: Boolean, default: false },
        isLockedOff: { type: Boolean, default: false },
        photoUrl: { type: String, default: '', trim: true },
      },
    },

    // 3 Mandatory Shift-Change Photos & Electricity Meter Readings
    electricity: {
      grando: { type: meterReadingSchema, default: () => ({}) },
      printdot: { type: meterReadingSchema, default: () => ({}) },
    },

    // Stocks Section (Blank lines -> Input Fields)
    stocks: {
      paper: {
        '58': { type: paperGradeSchema, default: () => ({}) },
        '56': { type: paperGradeSchema, default: () => ({}) },
        '44': { type: paperGradeSchema, default: () => ({}) },
        '38': { type: paperGradeSchema, default: () => ({}) },
      },
      consumables: {
        paperTap: { type: String, default: '', trim: true },
        tissue: { type: String, default: '', trim: true },
        cs: { type: String, default: '', trim: true },
        water: { type: String, default: '', trim: true },
      },
      ink: {
        grando: { type: cmykValueSchema, default: () => ({}) },
        printdot: { type: cmykValueSchema, default: () => ({}) },
      },
    },

    // Production Summary (Auto-populated from JobPrintLog + editable rows)
    production: {
      grandoJobs: { type: [productionRowSchema], default: [] },
      grandoTotalMtr: { type: Number, default: 0 },
      printdotJobs: { type: [productionRowSchema], default: [] },
      printdotTotalMtr: { type: Number, default: 0 },
      combinedTotalMtr: { type: Number, default: 0 },
    },

    // Cleaning Sign-Off (Toggles)
    cleaning: {
      machineAndPcClean: { type: Boolean, default: false },
      machineRoomClean: { type: Boolean, default: false },
    },

    notes: { type: String, default: '', trim: true },
    chatPostedAt: { type: Date, default: null },
    postedPhotoUrls: { type: [String], default: [] },
    submittedBy: { type: String, default: '', trim: true },
    startSubmittedAt: { type: Date, default: null },
    endSubmittedAt: { type: Date, default: null },
  },
  {
    timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' },
    collection: 'printShiftChecklists',
  }
);

printShiftChecklistSchema.index({ date: 1, shift: 1 }, { unique: true });
printShiftChecklistSchema.index({ created_at: -1 });

module.exports = mongoose.model('PrintShiftChecklist', printShiftChecklistSchema);
