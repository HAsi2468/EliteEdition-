const mongoose = require('mongoose');

const userSchema = new mongoose.Schema(
	{
		name: {
			type: String,
			required: true,
			trim: true,
		},
		email: {
			type: String,
			required: true,
			unique: true,
			trim: true,
			lowercase: true,
		},
		role: {
			type: String,
			required: true,
			enum: ['admin', 'user'],
			default: 'user',
		},
		isMainAdmin: {
			type: Boolean,
			default: false,
		},
		allowedCompanies: {
			type: [String],
			default: ['Elite Online', 'Elite Digital Print', 'Elite Stitching', 'Elite Edition', 'Elite Fabtex', 'Sobise', 'Ethno wear', 'Yamunaji', 'EXEDP'],
		},
		permissions: {
			type: [String],
			default: [],
		},
		department: {
			type: String,
			default: 'General',
		},
		about: {
			type: String,
			default: 'Hey there! I am using Elite Edition.',
			trim: true,
		},
		avatarUrl: {
			type: String,
			default: '',
			trim: true,
		},
		phone: {
			type: String,
			default: '',
			trim: true,
		},
		designerName: {
			type: String,
			default: '',
			trim: true,
		},
		canManageTasks: {
			type: Boolean,
			default: true,
		},
		canBroadcastChat: {
			type: Boolean,
			default: true,
		},
		canExportReports: {
			type: Boolean,
			default: true,
		},
		canDeleteRecords: {
			type: Boolean,
			default: true,
		},
		canViewFinancials: {
			type: Boolean,
			default: true,
		},
		canCreateJobCards: { type: Boolean, default: true },
		canEditJobCards: { type: Boolean, default: true },
		canDeleteJobCards: { type: Boolean, default: true },
		canAdvanceJobStage: { type: Boolean, default: true },
		canViewJobCosts: { type: Boolean, default: true },
		canCreateDesigns: { type: Boolean, default: true },
		canInputNewDesign: { type: Boolean, default: false },
		canEditDesigns: { type: Boolean, default: true },
		canDeleteDesigns: { type: Boolean, default: true },
		canViewDesignCosts: { type: Boolean, default: true },
		canAddFabricInward: { type: Boolean, default: true },
		canIssueFabricOutward: { type: Boolean, default: true },
		canTransferFabricLot: { type: Boolean, default: true },
		canDeleteFabricLogs: { type: Boolean, default: true },
		canViewFabricPrices: { type: Boolean, default: true },
		canCreateInvoices: { type: Boolean, default: true },
		canEditInvoiceRates: { type: Boolean, default: true },
		canCancelInvoices: { type: Boolean, default: true },
		canRecordPayments: { type: Boolean, default: true },
		canCreateStitchingJobs: { type: Boolean, default: true },
		canIssueStitchingChallans: { type: Boolean, default: true },
		canManageWorkerRates: { type: Boolean, default: true },
		status: {
			type: String,
			enum: ['Active', 'Inactive'],
			default: 'Active',
		},
		sessionRevokedAt: {
			type: Date,
			default: null,
		},
		tokenVersion: {
			type: Number,
			default: 0,
		},
		created_date_time: {
			type: Date,
			default: Date.now,
		},
		modified_date_time: {
			type: Date,
			default: Date.now,
		},
		pushSubscriptions: [
			{
				endpoint: {
					type: String,
					required: true,
					trim: true,
				},
				keys: {
					p256dh: {
						type: String,
						required: true,
						trim: true,
					},
					auth: {
						type: String,
						required: true,
						trim: true,
					},
				},
				deviceType: {
					type: String,
					enum: ['desktop', 'android', 'ios', 'unknown'],
					default: 'desktop',
				},
				deviceFingerprint: {
					type: String,
					trim: true,
					default: '',
				},
				userAgent: {
					type: String,
					trim: true,
					default: '',
				},
				createdAt: {
					type: Date,
					default: Date.now,
				},
				lastActiveAt: {
					type: Date,
					default: Date.now,
				},
			},
		],
		password: {
			type: String,
			required: true,
		},
	},
	{
		timestamps: false,
		collection: 'user',
	}
);

userSchema.index({ role: 1, status: 1 });
userSchema.index({ phone: 1 }, { sparse: true });
userSchema.index({ allowedCompanies: 1 });

const User = mongoose.model('User', userSchema, 'user');
module.exports = User;
