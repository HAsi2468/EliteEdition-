const mongoose = require('mongoose');

const printMachineStateSchema = new mongoose.Schema(
  {
    machineName: { type: String, required: true, unique: true, trim: true },
    status: {
      type: String,
      enum: ['Running', 'Head Cleaning', 'Maintenance', 'Idle'],
      default: 'Idle',
    },
    activeJobCardId: { type: mongoose.Schema.Types.ObjectId, ref: 'JobCard', default: null },
    activeJobNo: { type: String, default: '', trim: true },
    activeParty: { type: String, default: '', trim: true },
    activeDesignNo: { type: String, default: '', trim: true },
    currentOperator: { type: String, default: '', trim: true },
    speed1PMtrPerHr: { type: Number, default: 80, min: 1 },
    speed2PMtrPerHr: { type: Number, default: 45, min: 1 },
    notes: { type: String, default: '', trim: true },
    statusUpdatedAt: { type: Date, default: Date.now },
    updatedBy: { type: String, default: '', trim: true },
  },
  {
    timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' },
    collection: 'printMachineStates',
  }
);

module.exports = mongoose.model('PrintMachineState', printMachineStateSchema);
