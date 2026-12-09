const httpStatus = require('http-status').default;
const mongoose = require('mongoose');
const db = require('../db/models');
const ApiError = require('../utils/ApiError');
const { encryptData, decryptData } = require('../utils/auth');
const { recordAuditLog } = require('../utils/auditLogger');

const EMPLOYEE_CODE_COUNTER_ID = 'employee_code_AIM';
const EMPLOYEE_CODE_PREFIX = 'AIM';
const MAX_PIN_ATTEMPTS = 5;
const PIN_LOCK_MINUTES = 15;

const DEFAULT_POSITIONS = [
  { name: 'Designer', department: 'Design & Sampling' },
  { name: 'Colour Matcher', department: 'Design & Sampling' },
  { name: 'Stitching Master', department: 'Stitching & Cutting' },
  { name: 'Cutting Master', department: 'Stitching & Cutting' },
  { name: 'Printing Operator', department: 'Digital Print' },
  { name: 'Fusing / Quality Check', department: 'Production' },
  { name: 'Dispatch & Packaging', department: 'Inventory & Warehouse' },
  { name: 'Accounts Executive', department: 'Billing & Accounts' },
  { name: 'Sales Executive', department: 'Sales & CRM' },
  { name: 'Supervisor / Manager', department: 'Operations' },
];

function isAdminUser(user) {
  if (!user) return false;
  const role = String(user.role || '').toLowerCase();
  return (
    role === 'admin' ||
    role === 'superadmin' ||
    role === 'super_admin' ||
    user.isMainAdmin === true ||
    user.isAdmin === true
  );
}

function normalizeMobile(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 12 && digits.startsWith('91')) {
    return digits.slice(2);
  }
  if (digits.length === 11 && digits.startsWith('0')) {
    return digits.slice(1);
  }
  return digits;
}

function validateMobileFormat(digits, label = 'Mobile number') {
  if (!digits) return '';
  if (!/^\d{10}$/.test(digits)) {
    throw new ApiError(httpStatus.BAD_REQUEST, `${label} must be a valid 10-digit mobile number.`);
  }
  return digits;
}

function computeAgeFromDob(dobInput) {
  if (!dobInput) return null;
  const dob = new Date(dobInput);
  if (Number.isNaN(dob.getTime())) {
    throw new ApiError(httpStatus.BAD_REQUEST, 'Invalid Date of Birth format.');
  }
  const today = new Date();
  let age = today.getUTCFullYear() - dob.getUTCFullYear();
  const monthDiff = today.getUTCMonth() - dob.getUTCMonth();
  if (monthDiff < 0 || (monthDiff === 0 && today.getUTCDate() < dob.getUTCDate())) {
    age--;
  }
  if (age < 18) {
    throw new ApiError(httpStatus.BAD_REQUEST, 'Employee must be at least 18 years old.');
  }
  return age;
}

function buildFullName({ surname, firstName, parentsName, name }) {
  const parts = [surname, firstName, parentsName]
    .map((v) => String(v || '').trim())
    .filter(Boolean);
  if (parts.length > 0) {
    return parts.join(' ');
  }
  return String(name || '').trim();
}

function splitBestEffortName(fullName = '') {
  const clean = String(fullName || '').replace(/\([^)]*\)/g, '').trim();
  if (!clean) return { surname: '', firstName: '', parentsName: '' };
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length === 1) return { surname: '', firstName: parts[0], parentsName: '' };
  if (parts.length === 2) return { firstName: parts[0], surname: parts[1], parentsName: '' };
  return {
    firstName: parts[0],
    parentsName: parts.slice(1, -1).join(' '),
    surname: parts[parts.length - 1],
  };
}

function formatEmployeeCode(num, prefix = EMPLOYEE_CODE_PREFIX) {
  const n = Math.max(1, parseInt(num, 10) || 1);
  return `${prefix}-${String(n).padStart(3, '0')}`;
}

async function allocateNextEmployeeCode(prefix = EMPLOYEE_CODE_PREFIX) {
  const countersCol = mongoose.connection?.db?.collection('counters');
  const counterId = prefix === EMPLOYEE_CODE_PREFIX ? EMPLOYEE_CODE_COUNTER_ID : `employee_code_${prefix}`;
  if (countersCol) {
    // Only scan Employee collection once if the counter is not yet initialized
    const existingCounter = await countersCol.findOne({ _id: counterId });
    if (!existingCounter) {
      const re = new RegExp(`^${prefix}-(\\d+)$`, 'i');
      const existingDocs = await db.Employee.find({ employeeCode: re }).select('employeeCode').lean();
      let maxSeq = 0;
      for (const doc of existingDocs) {
        const m = String(doc.employeeCode || '').match(re);
        if (m) {
          const n = parseInt(m[1], 10);
          if (!Number.isNaN(n) && n > maxSeq) maxSeq = n;
        }
      }
      await countersCol.updateOne({ _id: counterId }, { $max: { seq: maxSeq } }, { upsert: true });
    }
    for (let i = 0; i < 20; i++) {
      const res = await countersCol.findOneAndUpdate(
        { _id: counterId },
        { $inc: { seq: 1 } },
        { returnDocument: 'after', upsert: true }
      );
      const nextVal = res?.value?.seq ?? res?.seq ?? (i + 1);
      const code = formatEmployeeCode(nextVal, prefix);
      const exists = await db.Employee.exists({ employeeCode: code });
      if (!exists) return code;
    }
  }

  const count = await db.Employee.countDocuments();
  return formatEmployeeCode(count + 1, prefix);
}

function normalizeAndValidateDocuments(inputDocImages = {}, inputDocuments = {}, existingDocImages = {}) {
  const mergedImages = {
    aadharCard: String(inputDocImages.aadharCard !== undefined ? inputDocImages.aadharCard : (existingDocImages.aadharCard || '')).trim(),
    panCard: String(inputDocImages.panCard !== undefined ? inputDocImages.panCard : (existingDocImages.panCard || '')).trim(),
    chequePhoto: String(inputDocImages.chequePhoto !== undefined ? inputDocImages.chequePhoto : (existingDocImages.chequePhoto || '')).trim(),
    photo1: String(inputDocImages.photo1 !== undefined ? inputDocImages.photo1 : (existingDocImages.photo1 || '')).trim(),
    photo2: String(inputDocImages.photo2 !== undefined ? inputDocImages.photo2 : (existingDocImages.photo2 || '')).trim(),
  };

  const resolveDocFlag = (imgKey, docKey) => {
    if (mergedImages[imgKey]) return true;
    if (inputDocImages[imgKey] !== undefined && String(inputDocImages[imgKey] || '').trim() === '') return false;
    return Boolean(inputDocuments[docKey]);
  };

  const docs = {
    aadharCard: resolveDocFlag('aadharCard', 'aadharCard'),
    panCard: resolveDocFlag('panCard', 'panCard'),
    chequePhoto: resolveDocFlag('chequePhoto', 'chequePhoto'),
    twoPhotos: (mergedImages.photo1 && mergedImages.photo2)
      ? true
      : ((inputDocImages.photo1 !== undefined && String(inputDocImages.photo1 || '').trim() === '') ||
         (inputDocImages.photo2 !== undefined && String(inputDocImages.photo2 || '').trim() === ''))
        ? false
        : Boolean(inputDocuments.twoPhotos),
  };

  return { documentImages: mergedImages, documents: docs };
}

function normalizeIdentityAndBank(payload = {}) {
  const aadharDigits = payload.aadharNumber !== undefined
    ? String(payload.aadharNumber || '').replace(/\s+/g, '')
    : undefined;
  if (aadharDigits !== undefined && aadharDigits !== '' && !/^\d{12}$/.test(aadharDigits)) {
    throw new ApiError(httpStatus.BAD_REQUEST, 'Aadhar Card No. must be a valid 12-digit number.');
  }

  const panUpper = payload.panNumber !== undefined
    ? String(payload.panNumber || '').trim().toUpperCase()
    : undefined;
  if (panUpper !== undefined && panUpper !== '' && !/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(panUpper)) {
    throw new ApiError(httpStatus.BAD_REQUEST, 'PAN Card No. must follow valid format (e.g., ABCDE1234F).');
  }

  let bankDetails;
  if (payload.bankDetails && typeof payload.bankDetails === 'object') {
    const ifscUpper = String(payload.bankDetails.ifscCode || '').trim().toUpperCase();
    if (ifscUpper && !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifscUpper)) {
      throw new ApiError(httpStatus.BAD_REQUEST, 'IFSC Code must follow valid 11-character format (e.g., HDFC0001234).');
    }
    bankDetails = {
      accountHolderName: String(payload.bankDetails.accountHolderName || '').trim(),
      bankName: String(payload.bankDetails.bankName || '').trim(),
      accountNumber: String(payload.bankDetails.accountNumber || '').trim(),
      ifscCode: ifscUpper,
      branchName: String(payload.bankDetails.branchName || '').trim(),
      upiId: String(payload.bankDetails.upiId || '').trim(),
    };
  }

  return { aadharDigits, panUpper, bankDetails };
}

function normalizeExperience(expInput) {
  if (!expInput || typeof expInput !== 'object') return undefined;
  const rawCompanies = Array.isArray(expInput.companies) ? expInput.companies : [];
  const companies = rawCompanies
    .map((c) => ({
      companyName: String(c?.companyName || '').trim(),
      years: Math.max(0, Number(c?.years) || 0),
    }))
    .filter((c) => c.companyName || c.years > 0);

  const summed = Number(companies.reduce((acc, c) => acc + (Number(c.years) || 0), 0).toFixed(1));
  const explicitTotal = expInput.totalYears !== undefined && expInput.totalYears !== '' && expInput.totalYears !== null
    ? Number(expInput.totalYears)
    : summed;
  if (Number.isNaN(explicitTotal) || explicitTotal < 0) {
    throw new ApiError(httpStatus.BAD_REQUEST, 'Total Experience (Years) cannot be negative.');
  }

  return {
    totalYears: explicitTotal > 0 ? explicitTotal : summed,
    companies,
  };
}

function computeProfileCompletion(emp) {
  if (!emp) return 0;
  const checks = [
    Boolean(emp.firstName),
    Boolean(emp.surname),
    Boolean(emp.positionId),
    Boolean(emp.imageUrl),
    Boolean(emp.dob),
    Boolean(emp.contactNumber),
    Boolean(emp.permanentAddress),
    Boolean(emp.aadharNumber),
    Boolean(emp.panNumber),
    Boolean(emp.bankDetails?.accountNumber && emp.bankDetails?.ifscCode),
    Boolean(emp.documents?.aadharCard),
    Boolean(emp.documents?.panCard),
    Boolean(emp.documents?.chequePhoto),
    Boolean(emp.documents?.twoPhotos),
  ];
  const passed = checks.filter(Boolean).length;
  return Math.round((passed / checks.length) * 100);
}

function formatEmployeeOutput(doc) {
  if (!doc) return null;
  const plain = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
  delete plain.pinHash;
  delete plain.pinFailedAttempts;
  delete plain.pinLockedUntil;
  plain.id = String(plain._id);
  plain.profileCompletion = computeProfileCompletion(plain);
  return plain;
}

// ── POSITIONS MASTER ──────────────────────────────────────────────────────────

let _positionsSeeded = false;
async function ensureDefaultPositions() {
  if (_positionsSeeded) return;
  const count = await db.Position.countDocuments();
  if (count === 0) {
    await db.Position.insertMany(DEFAULT_POSITIONS.map((p) => ({ ...p, isActive: true }))).catch(() => {});
  }
  _positionsSeeded = true;
}

async function listPositions({ includeInactive = false } = {}) {
  await ensureDefaultPositions();
  const filter = includeInactive ? {} : { isActive: true };
  const rows = await db.Position.find(filter).sort({ name: 1 }).lean();
  return rows.map((p) => ({ ...p, id: String(p._id) }));
}

async function createPosition(body, adminUser) {
  const name = String(body.name || '').trim();
  if (!name) {
    throw new ApiError(httpStatus.BAD_REQUEST, 'Position name is required.');
  }
  const existing = await db.Position.findOne({
    name: new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i'),
  }).lean();
  if (existing) {
    throw new ApiError(httpStatus.CONFLICT, `Position "${name}" already exists.`);
  }
  const doc = await db.Position.create({
    name,
    department: String(body.department || 'General').trim() || 'General',
    description: String(body.description || '').trim(),
    isActive: body.isActive !== undefined ? Boolean(body.isActive) : true,
    createdBy: adminUser?._id || adminUser?.id || null,
  });
  return { ...doc.toObject(), id: String(doc._id) };
}

async function updatePosition(id, body) {
  const pos = await db.Position.findById(id);
  if (!pos) throw new ApiError(httpStatus.NOT_FOUND, 'Position not found.');
  if (body.name !== undefined) {
    const clean = String(body.name || '').trim();
    if (!clean) throw new ApiError(httpStatus.BAD_REQUEST, 'Position name cannot be empty.');
    pos.name = clean;
  }
  if (body.department !== undefined) pos.department = String(body.department || 'General').trim() || 'General';
  if (body.description !== undefined) pos.description = String(body.description || '').trim();
  if (body.isActive !== undefined) pos.isActive = Boolean(body.isActive);
  await pos.save();
  return { ...pos.toObject(), id: String(pos._id) };
}

async function deletePosition(id) {
  const inUse = await db.Employee.countDocuments({ positionId: id });
  if (inUse > 0) {
    const updated = await db.Position.findByIdAndUpdate(id, { $set: { isActive: false } }, { new: true }).lean();
    if (!updated) throw new ApiError(httpStatus.NOT_FOUND, 'Position not found.');
    return { deactivated: true, position: { ...updated, id: String(updated._id) } };
  }
  const deleted = await db.Position.findByIdAndDelete(id).lean();
  if (!deleted) throw new ApiError(httpStatus.NOT_FOUND, 'Position not found.');
  return { deleted: true };
}

// ── EMPLOYEES CRUD & ADMIN REVIEW ─────────────────────────────────────────────

async function listEmployees(query = {}) {
  const { search = '', onboardingStatus = 'all', isActive = 'all', positionId = 'all' } = query;
  const filter = {};
  if (onboardingStatus && onboardingStatus !== 'all') {
    filter.onboardingStatus = onboardingStatus;
  }
  if (isActive === 'true') filter.isActive = true;
  if (isActive === 'false') filter.isActive = false;
  if (positionId && positionId !== 'all' && mongoose.Types.ObjectId.isValid(positionId)) {
    filter.positionId = positionId;
  }
  if (search && String(search).trim()) {
    const re = new RegExp(String(search).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.$or = [
      { employeeCode: re },
      { name: re },
      { firstName: re },
      { surname: re },
      { contactNumber: re },
      { panNumber: re },
      { aadharNumber: re },
    ];
  }

  const rows = await db.Employee.find(filter)
    .populate('positionId', 'name department isActive')
    .populate('userId', 'name email role status department')
    .sort({ createdAt: -1 })
    .lean();

  const summary = {
    total: rows.length,
    approved: rows.filter((r) => r.onboardingStatus === 'approved').length,
    submitted: rows.filter((r) => r.onboardingStatus === 'submitted').length,
    pendingSubmission: rows.filter((r) => r.onboardingStatus === 'pending_submission').length,
    rejected: rows.filter((r) => r.onboardingStatus === 'rejected').length,
    active: rows.filter((r) => r.isActive !== false).length,
  };

  return {
    rows: rows.map(formatEmployeeOutput),
    summary,
  };
}

async function getEmployeeById(id) {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new ApiError(httpStatus.BAD_REQUEST, 'Invalid employee ID.');
  }
  const doc = await db.Employee.findById(id)
    .populate('positionId', 'name department isActive')
    .populate('userId', 'name email role status department phone allowedCompanies')
    .lean();
  if (!doc) throw new ApiError(httpStatus.NOT_FOUND, 'Employee not found.');
  return formatEmployeeOutput(doc);
}

async function resolvePinHashOnCreate(rawPin, cleanMobile) {
  const trimmedPin = String(rawPin || '').trim();
  const effectivePin = trimmedPin || (cleanMobile.length >= 4 ? cleanMobile.slice(-4) : '');
  if (!effectivePin) {
    return { pinHash: '', mustChangePin: true };
  }
  if (!/^\d{4,8}$/.test(effectivePin)) {
    throw new ApiError(httpStatus.BAD_REQUEST, 'PIN must be 4 to 8 digits.');
  }
  const pinHash = await encryptData(effectivePin);
  return { pinHash, mustChangePin: !trimmedPin };
}

async function createEmployeeByAdmin(body, adminUser) {
  const cleanMobile = validateMobileFormat(normalizeMobile(body.contactNumber), 'Primary Mobile Number');
  if (!cleanMobile) {
    throw new ApiError(httpStatus.BAD_REQUEST, 'Primary Mobile Number is required.');
  }

  const existingMobile = await db.Employee.findOne({ contactNumber: cleanMobile }).select('_id employeeCode name').lean();
  if (existingMobile) {
    throw new ApiError(
      httpStatus.CONFLICT,
      `Primary Mobile Number already belongs to ${existingMobile.name} (${existingMobile.employeeCode}).`
    );
  }

  if (!body.positionId || !mongoose.Types.ObjectId.isValid(body.positionId)) {
    throw new ApiError(httpStatus.BAD_REQUEST, 'Application For (Position) is required.');
  }
  const pos = await db.Position.findById(body.positionId).lean();
  if (!pos) throw new ApiError(httpStatus.BAD_REQUEST, 'Selected Position does not exist.');

  const firstName = String(body.firstName || '').trim();
  const surname = String(body.surname || '').trim();
  const parentsName = String(body.parentsName || '').trim();
  const builtName = buildFullName({ surname, firstName, parentsName, name: body.name });
  if (!builtName) {
    throw new ApiError(httpStatus.BAD_REQUEST, 'Employee Name (Surname / First Name) is required.');
  }

  let dobDate = null;
  let ageVal = null;
  if (body.dob) {
    dobDate = new Date(body.dob);
    ageVal = computeAgeFromDob(dobDate);
  } else if (body.age !== undefined && body.age !== null && body.age !== '') {
    ageVal = Number(body.age);
    if (Number.isNaN(ageVal) || ageVal < 18) {
      throw new ApiError(httpStatus.BAD_REQUEST, 'Age must be at least 18.');
    }
  }

  const { aadharDigits, panUpper, bankDetails } = normalizeIdentityAndBank(body);
  const { documentImages, documents } = normalizeAndValidateDocuments(body.documentImages, body.documents);
  const experience = normalizeExperience(body.experience) || { totalYears: 0, companies: [] };
  const { pinHash, mustChangePin } = await resolvePinHashOnCreate(body.pin, cleanMobile);
  const employeeCode = await allocateNextEmployeeCode();

  // Auto-link matching ERP User if userId passed or phone matches
  let linkedUserId = body.userId && mongoose.Types.ObjectId.isValid(body.userId) ? body.userId : null;
  if (!linkedUserId) {
    const matchedUser = await db.user.findOne({
      $or: [{ phone: cleanMobile }, { phone: `+91${cleanMobile}` }],
    }).select('_id').lean();
    if (matchedUser) linkedUserId = matchedUser._id;
  }

  const created = await db.Employee.create({
    employeeCode,
    imageUrl: String(body.imageUrl || '').trim(),
    positionId: pos._id,
    applicationDate: body.applicationDate ? new Date(body.applicationDate) : new Date(),
    pinHash,
    mustChangePin,
    isActive: body.isActive !== undefined ? Boolean(body.isActive) : true,
    userId: linkedUserId,
    allowedCompanies: Array.isArray(body.allowedCompanies) ? body.allowedCompanies : [],
    onboardingStatus: body.onboardingStatus || 'approved',
    reviewedAt: (!body.onboardingStatus || body.onboardingStatus === 'approved') ? new Date() : null,
    reviewedBy: (!body.onboardingStatus || body.onboardingStatus === 'approved') ? (adminUser?._id || adminUser?.id || null) : null,
    referencePerson: {
      name: String(body.referencePerson?.name || '').trim(),
      contactNumber: validateMobileFormat(normalizeMobile(body.referencePerson?.contactNumber), 'Reference Mobile No.') || '',
      relation: String(body.referencePerson?.relation || '').trim(),
    },
    surname,
    firstName,
    parentsName,
    name: builtName,
    dob: dobDate,
    age: ageVal,
    languagesKnown: String(body.languagesKnown || '').trim(),
    permanentAddress: String(body.permanentAddress || '').trim(),
    contactNumber: cleanMobile,
    homeContactNumber: normalizeMobile(body.homeContactNumber) || String(body.homeContactNumber || '').trim(),
    maritalStatus: ['yes', 'no', ''].includes(body.maritalStatus) ? body.maritalStatus : '',
    familyMembersCount: body.familyMembersCount !== undefined && body.familyMembersCount !== '' && body.familyMembersCount !== null
      ? Math.max(0, Number(body.familyMembersCount) || 0)
      : null,
    aadharNumber: aadharDigits || '',
    panNumber: panUpper || '',
    bankDetails: bankDetails || {},
    documents,
    documentImages,
    experience,
  });

  if (linkedUserId) {
    await db.user.findByIdAndUpdate(linkedUserId, {
      $set: {
        phone: cleanMobile,
        ...(body.imageUrl ? { avatarUrl: String(body.imageUrl).trim() } : {}),
      },
    }).catch(() => {});
  }

  recordAuditLog({
    req: { user: adminUser },
    category: 'USER',
    action: 'EMPLOYEE_CREATED',
    targetType: 'Employee',
    targetId: String(created._id),
    targetLabel: `${created.name} (${created.employeeCode})`,
    details: { position: pos.name, contactNumber: cleanMobile, onboardingStatus: created.onboardingStatus },
  });

  return getEmployeeById(created._id);
}

async function applyEmployeeUpdates(emp, body, { isSelf = false } = {}) {
  if (body.imageUrl !== undefined) emp.imageUrl = String(body.imageUrl || '').trim();

  if (body.positionId !== undefined) {
    if (body.positionId === '' || body.positionId === null) {
      if (!isSelf) throw new ApiError(httpStatus.BAD_REQUEST, 'Position is required.');
    } else if (!mongoose.Types.ObjectId.isValid(body.positionId)) {
      throw new ApiError(httpStatus.BAD_REQUEST, 'Invalid Position ID.');
    } else {
      const pos = await db.Position.findById(body.positionId).lean();
      if (!pos) throw new ApiError(httpStatus.BAD_REQUEST, 'Selected Position not found.');
      emp.positionId = pos._id;
    }
  }

  if (!isSelf) {
    if (body.applicationDate !== undefined && body.applicationDate) {
      emp.applicationDate = new Date(body.applicationDate);
    }
    if (body.isActive !== undefined) emp.isActive = Boolean(body.isActive);
    if (Array.isArray(body.allowedCompanies)) emp.allowedCompanies = body.allowedCompanies;
    if (body.onboardingStatus && ['pending_submission', 'submitted', 'approved', 'rejected'].includes(body.onboardingStatus)) {
      emp.onboardingStatus = body.onboardingStatus;
    }
  }

  if (body.pin !== undefined && String(body.pin || '').trim() !== '') {
    const cleanPin = String(body.pin).trim();
    if (!/^\d{4,8}$/.test(cleanPin)) {
      throw new ApiError(httpStatus.BAD_REQUEST, 'PIN must be 4 to 8 digits.');
    }
    emp.pinHash = await encryptData(cleanPin);
    emp.mustChangePin = false;
    emp.pinFailedAttempts = 0;
    emp.pinLockedUntil = null;
  }

  if (body.surname !== undefined) emp.surname = String(body.surname || '').trim();
  if (body.firstName !== undefined) emp.firstName = String(body.firstName || '').trim();
  if (body.parentsName !== undefined) emp.parentsName = String(body.parentsName || '').trim();
  emp.name = buildFullName({
    surname: emp.surname,
    firstName: emp.firstName,
    parentsName: emp.parentsName,
    name: body.name !== undefined ? body.name : emp.name,
  });

  if (body.dob !== undefined) {
    if (!body.dob) {
      emp.dob = null;
    } else {
      emp.dob = new Date(body.dob);
      emp.age = computeAgeFromDob(emp.dob);
    }
  } else if (body.age !== undefined && body.age !== null && body.age !== '') {
    const ageNum = Number(body.age);
    if (Number.isNaN(ageNum) || ageNum < 18) {
      throw new ApiError(httpStatus.BAD_REQUEST, 'Age must be at least 18.');
    }
    emp.age = ageNum;
  }

  if (body.contactNumber !== undefined) {
    const cleanMobile = validateMobileFormat(normalizeMobile(body.contactNumber), 'Primary Mobile Number');
    if (cleanMobile && cleanMobile !== emp.contactNumber) {
      const clash = await db.Employee.findOne({ contactNumber: cleanMobile, _id: { $ne: emp._id } }).select('_id employeeCode name').lean();
      if (clash) {
        throw new ApiError(httpStatus.CONFLICT, `Mobile number already belongs to ${clash.name} (${clash.employeeCode}).`);
      }
    }
    emp.contactNumber = cleanMobile;
    if (!emp.pinHash && cleanMobile.length >= 4) {
      emp.pinHash = await encryptData(cleanMobile.slice(-4));
      emp.mustChangePin = true;
    }
  }

  if (body.homeContactNumber !== undefined) {
    emp.homeContactNumber = normalizeMobile(body.homeContactNumber) || String(body.homeContactNumber || '').trim();
  }
  if (body.languagesKnown !== undefined) emp.languagesKnown = String(body.languagesKnown || '').trim();
  if (body.permanentAddress !== undefined) emp.permanentAddress = String(body.permanentAddress || '').trim();
  if (body.maritalStatus !== undefined && ['yes', 'no', ''].includes(body.maritalStatus)) {
    emp.maritalStatus = body.maritalStatus;
  }
  if (body.familyMembersCount !== undefined) {
    emp.familyMembersCount = (body.familyMembersCount === '' || body.familyMembersCount === null)
      ? null
      : Math.max(0, Number(body.familyMembersCount) || 0);
  }

  if (body.referencePerson && typeof body.referencePerson === 'object') {
    emp.referencePerson = {
      name: String(body.referencePerson.name !== undefined ? body.referencePerson.name : (emp.referencePerson?.name || '')).trim(),
      contactNumber: body.referencePerson.contactNumber !== undefined
        ? (validateMobileFormat(normalizeMobile(body.referencePerson.contactNumber), 'Reference Mobile No.') || '')
        : (emp.referencePerson?.contactNumber || ''),
      relation: String(body.referencePerson.relation !== undefined ? body.referencePerson.relation : (emp.referencePerson?.relation || '')).trim(),
    };
  }

  const { aadharDigits, panUpper, bankDetails } = normalizeIdentityAndBank(body);
  if (aadharDigits !== undefined) emp.aadharNumber = aadharDigits;
  if (panUpper !== undefined) emp.panNumber = panUpper;
  if (bankDetails !== undefined) emp.bankDetails = bankDetails;

  if (body.documentImages !== undefined || body.documents !== undefined) {
    const { documentImages, documents } = normalizeAndValidateDocuments(
      body.documentImages || {},
      body.documents || {},
      emp.documentImages || {}
    );
    emp.documentImages = documentImages;
    emp.documents = documents;
  }

  if (body.experience !== undefined) {
    emp.experience = normalizeExperience(body.experience);
  }

  return emp;
}

async function updateEmployeeByAdmin(id, body, adminUser) {
  const emp = await db.Employee.findById(id).select('+pinHash');
  if (!emp) throw new ApiError(httpStatus.NOT_FOUND, 'Employee not found.');

  await applyEmployeeUpdates(emp, body, { isSelf: false });
  await emp.save();

  if (emp.userId) {
    const userUpdates = {};
    if (emp.name) userUpdates.name = emp.name;
    if (emp.contactNumber) userUpdates.phone = emp.contactNumber;
    if (emp.imageUrl) userUpdates.avatarUrl = emp.imageUrl;
    if (Object.keys(userUpdates).length > 0) {
      await db.user.findByIdAndUpdate(emp.userId, { $set: userUpdates }).catch(() => {});
    }
  }

  recordAuditLog({
    req: { user: adminUser },
    category: 'USER',
    action: 'EMPLOYEE_UPDATED',
    targetType: 'Employee',
    targetId: String(emp._id),
    targetLabel: `${emp.name} (${emp.employeeCode})`,
  });

  return getEmployeeById(emp._id);
}

async function reviewEmployeeOnboarding(id, { action, reviewNote = '' }, adminUser) {
  const emp = await db.Employee.findById(id);
  if (!emp) throw new ApiError(httpStatus.NOT_FOUND, 'Employee not found.');
  if (!['approve', 'reject'].includes(action)) {
    throw new ApiError(httpStatus.BAD_REQUEST, 'Action must be "approve" or "reject".');
  }

  emp.onboardingStatus = action === 'approve' ? 'approved' : 'rejected';
  emp.reviewedAt = new Date();
  emp.reviewedBy = adminUser?._id || adminUser?.id || null;
  emp.reviewNote = String(reviewNote || '').trim();
  if (action === 'approve') {
    emp.isActive = true;
  }
  await emp.save();

  recordAuditLog({
    req: { user: adminUser },
    category: 'USER',
    action: action === 'approve' ? 'EMPLOYEE_ONBOARDING_APPROVED' : 'EMPLOYEE_ONBOARDING_REJECTED',
    targetType: 'Employee',
    targetId: String(emp._id),
    targetLabel: `${emp.name} (${emp.employeeCode})`,
    details: { reviewNote: emp.reviewNote },
  });

  return getEmployeeById(emp._id);
}

async function deleteEmployee(id, adminUser) {
  const deleted = await db.Employee.findByIdAndDelete(id).lean();
  if (!deleted) throw new ApiError(httpStatus.NOT_FOUND, 'Employee not found.');
  recordAuditLog({
    req: { user: adminUser },
    category: 'USER',
    action: 'EMPLOYEE_DELETED',
    targetType: 'Employee',
    targetId: String(id),
    targetLabel: `${deleted.name} (${deleted.employeeCode})`,
  });
  return { success: true };
}

// ── SYNC EXISTING 50% ERP USERS ───────────────────────────────────────────────

async function syncExistingUsersToEmployees(adminUser) {
  await ensureDefaultPositions();
  const positions = await db.Position.find({ isActive: true }).lean();
  const findPosForDept = (dept = '') => {
    const clean = String(dept || '').toLowerCase();
    if (!clean) return null;
    const match = positions.find((p) =>
      p.department.toLowerCase().includes(clean) || clean.includes(p.name.toLowerCase())
    );
    return match?._id || null;
  };

  const users = await db.user.find({
    name: { $not: /^TEST/i },
    email: { $not: /test-load|qa-bot|testbot/i },
    isTest: { $ne: true },
  })
    .select('_id name email phone avatarUrl department status allowedCompanies created_date_time')
    .sort({ created_date_time: 1 })
    .lean();

  let createdCount = 0;
  let linkedCount = 0;
  let skippedCount = 0;

  for (const u of users) {
    const existingByUser = await db.Employee.findOne({ userId: u._id }).select('_id').lean();
    if (existingByUser) {
      skippedCount++;
      continue;
    }

    const cleanMobile = normalizeMobile(u.phone);
    const validMobile = /^\d{10}$/.test(cleanMobile) ? cleanMobile : '';

    if (validMobile) {
      const existingByMobile = await db.Employee.findOne({ contactNumber: validMobile });
      if (existingByMobile) {
        if (!existingByMobile.userId) {
          existingByMobile.userId = u._id;
          await existingByMobile.save();
          linkedCount++;
        } else {
          skippedCount++;
        }
        continue;
      }
    }

    const { surname, firstName, parentsName } = splitBestEffortName(u.name);
    const employeeCode = await allocateNextEmployeeCode();
    const { pinHash, mustChangePin } = await resolvePinHashOnCreate('', validMobile);

    await db.Employee.create({
      employeeCode,
      imageUrl: String(u.avatarUrl || '').trim(),
      positionId: findPosForDept(u.department),
      applicationDate: u.created_date_time || new Date(),
      pinHash,
      mustChangePin,
      isActive: u.status !== 'Inactive',
      userId: u._id,
      allowedCompanies: Array.isArray(u.allowedCompanies) ? u.allowedCompanies : [],
      onboardingStatus: 'pending_submission',
      surname,
      firstName,
      parentsName,
      name: String(u.name || 'Staff Member').trim(),
      contactNumber: validMobile,
    });
    createdCount++;
  }

  recordAuditLog({
    req: { user: adminUser },
    category: 'USER',
    action: 'EMPLOYEES_SYNCED_FROM_USERS',
    targetType: 'Employee',
    targetLabel: `Synced ${createdCount} new + ${linkedCount} linked`,
    details: { createdCount, linkedCount, skippedCount },
  });

  return { createdCount, linkedCount, skippedCount, totalUsersScanned: users.length };
}

// ── SELF-ONBOARDING (LOGGED-IN STAFF / EXISTING USERS) ────────────────────────

async function findEmployeeForActor(actor) {
  if (!actor) return null;
  if (actor.employeeId && mongoose.Types.ObjectId.isValid(actor.employeeId)) {
    return db.Employee.findById(actor.employeeId).select('+pinHash');
  }
  const actorId = actor._id || actor.id;
  if (actorId && mongoose.Types.ObjectId.isValid(actorId)) {
    const byUser = await db.Employee.findOne({ userId: actorId }).select('+pinHash');
    if (byUser) return byUser;
  }
  const cleanPhone = normalizeMobile(actor.phone);
  if (cleanPhone && /^\d{10}$/.test(cleanPhone)) {
    return db.Employee.findOne({ contactNumber: cleanPhone }).select('+pinHash');
  }
  return null;
}

async function getMyOnboardingProfile(actor) {
  const emp = await findEmployeeForActor(actor);
  if (emp) {
    const full = await getEmployeeById(emp._id);
    return { employee: full, exists: true };
  }

  // Legacy User who hasn't been synced into Employee yet -> return helpful seed
  const split = splitBestEffortName(actor?.name || '');
  const cleanPhone = normalizeMobile(actor?.phone || '');
  return {
    exists: false,
    employee: null,
    userSeed: {
      userId: String(actor?._id || actor?.id || ''),
      name: actor?.name || '',
      firstName: split.firstName,
      surname: split.surname,
      parentsName: split.parentsName,
      contactNumber: /^\d{10}$/.test(cleanPhone) ? cleanPhone : '',
      imageUrl: actor?.avatarUrl || '',
      department: actor?.department || '',
      allowedCompanies: Array.isArray(actor?.allowedCompanies) ? actor.allowedCompanies : [],
      onboardingStatus: 'pending_submission',
    },
  };
}

async function saveOrSubmitMyOnboarding(actor, body, { submit = false } = {}) {
  let emp = await findEmployeeForActor(actor);

  if (!emp) {
    // Auto-create & link an Employee profile for this existing ERP User
    const actorId = actor._id || actor.id;
    const cleanMobile = validateMobileFormat(normalizeMobile(body.contactNumber || actor.phone), 'Primary Mobile Number');
    if (submit && !cleanMobile) {
      throw new ApiError(httpStatus.BAD_REQUEST, 'Primary Mobile Number is required to submit onboarding.');
    }
    if (cleanMobile) {
      const clash = await db.Employee.findOne({ contactNumber: cleanMobile }).select('_id name employeeCode').lean();
      if (clash) {
        throw new ApiError(httpStatus.CONFLICT, `Mobile number already belongs to ${clash.name} (${clash.employeeCode}).`);
      }
    }
    const employeeCode = await allocateNextEmployeeCode();
    const { pinHash, mustChangePin } = await resolvePinHashOnCreate(body.pin, cleanMobile);
    const split = splitBestEffortName(actor.name || '');

    emp = new db.Employee({
      employeeCode,
      userId: mongoose.Types.ObjectId.isValid(actorId) ? actorId : null,
      allowedCompanies: Array.isArray(actor.allowedCompanies) ? actor.allowedCompanies : [],
      applicationDate: actor.created_date_time || new Date(),
      isActive: true,
      onboardingStatus: 'pending_submission',
      firstName: split.firstName,
      surname: split.surname,
      parentsName: split.parentsName,
      name: String(actor.name || 'Employee').trim(),
      contactNumber: cleanMobile,
      imageUrl: String(actor.avatarUrl || '').trim(),
      pinHash,
      mustChangePin,
    });
  }

  await applyEmployeeUpdates(emp, body, { isSelf: true });

  if (submit) {
    if (!emp.firstName || !emp.surname) {
      throw new ApiError(httpStatus.BAD_REQUEST, 'Surname and First Name are required before submitting.');
    }
    if (!emp.positionId) {
      throw new ApiError(httpStatus.BAD_REQUEST, 'Please select Application For (Work / Position) before submitting.');
    }
    if (!emp.contactNumber || !/^\d{10}$/.test(emp.contactNumber)) {
      throw new ApiError(httpStatus.BAD_REQUEST, 'A valid 10-digit Primary Mobile Number is required before submitting.');
    }
    if (!emp.dob) {
      throw new ApiError(httpStatus.BAD_REQUEST, 'Date of Birth is required before submitting.');
    }
    emp.age = computeAgeFromDob(emp.dob);
    emp.onboardingStatus = 'submitted';
    emp.submittedAt = new Date();
    emp.reviewNote = '';
  }

  await emp.save();

  // Keep linked User phone/avatar synced gently
  if (emp.userId) {
    const userSet = {};
    if (emp.contactNumber) userSet.phone = emp.contactNumber;
    if (emp.imageUrl) userSet.avatarUrl = emp.imageUrl;
    if (Object.keys(userSet).length > 0) {
      await db.user.findByIdAndUpdate(emp.userId, { $set: userSet }).catch(() => {});
    }
  }

  return getEmployeeById(emp._id);
}

async function changeMyPin(actor, { currentPin, newPin }) {
  const emp = await findEmployeeForActor(actor);
  if (!emp) {
    throw new ApiError(httpStatus.NOT_FOUND, 'Employee profile not found. Please save your profile first.');
  }
  const cleanNew = String(newPin || '').trim();
  if (!/^\d{4,8}$/.test(cleanNew)) {
    throw new ApiError(httpStatus.BAD_REQUEST, 'New PIN must be 4 to 8 digits.');
  }
  if (emp.pinHash && !emp.mustChangePin) {
    const cleanCurrent = String(currentPin || '').trim();
    if (!cleanCurrent) {
      throw new ApiError(httpStatus.BAD_REQUEST, 'Current PIN is required.');
    }
    const ok = await decryptData(cleanCurrent, emp.pinHash);
    if (!ok) {
      throw new ApiError(httpStatus.UNAUTHORIZED, 'Current PIN is incorrect.');
    }
  }
  emp.pinHash = await encryptData(cleanNew);
  emp.mustChangePin = false;
  emp.pinFailedAttempts = 0;
  emp.pinLockedUntil = null;
  await emp.save();
  return { success: true, mustChangePin: false };
}

// ── EMPLOYEE MOBILE + PIN LOGIN ───────────────────────────────────────────────

async function loginEmployeeWithMobileAndPin({ contactNumber, pin }) {
  const cleanMobile = validateMobileFormat(normalizeMobile(contactNumber), 'Mobile Number');
  const cleanPin = String(pin || '').trim();
  if (!cleanMobile || !cleanPin) {
    throw new ApiError(httpStatus.BAD_REQUEST, 'Mobile number and PIN are required.');
  }

  const emp = await db.Employee.findOne({ contactNumber: cleanMobile })
    .select('+pinHash +pinFailedAttempts +pinLockedUntil')
    .populate('positionId', 'name department');

  if (!emp) {
    throw new ApiError(httpStatus.UNAUTHORIZED, 'Invalid mobile number or PIN.');
  }
  if (emp.isActive === false) {
    throw new ApiError(httpStatus.UNAUTHORIZED, 'Your employee account is inactive. Contact Admin.');
  }
  if (emp.pinLockedUntil && new Date(emp.pinLockedUntil).getTime() > Date.now()) {
    const minsLeft = Math.ceil((new Date(emp.pinLockedUntil).getTime() - Date.now()) / 60000);
    throw new ApiError(httpStatus.TOO_MANY_REQUESTS, `Too many wrong PIN attempts. Try again in ${minsLeft} minute(s).`);
  }
  if (!emp.pinHash) {
    throw new ApiError(httpStatus.UNAUTHORIZED, 'PIN login is not configured yet. Ask Admin to set your PIN.');
  }

  const isMatch = await decryptData(cleanPin, emp.pinHash);
  if (!isMatch) {
    const attempts = (emp.pinFailedAttempts || 0) + 1;
    emp.pinFailedAttempts = attempts;
    if (attempts >= MAX_PIN_ATTEMPTS) {
      emp.pinLockedUntil = new Date(Date.now() + PIN_LOCK_MINUTES * 60 * 1000);
      emp.pinFailedAttempts = 0;
    }
    await emp.save();
    throw new ApiError(httpStatus.UNAUTHORIZED, 'Invalid mobile number or PIN.');
  }

  // Reset failed attempt counter on success
  if (emp.pinFailedAttempts > 0 || emp.pinLockedUntil) {
    emp.pinFailedAttempts = 0;
    emp.pinLockedUntil = null;
    await emp.save();
  }

  // If this Employee is linked to an active ERP User account, return full ERP User session!
  if (emp.userId) {
    const linkedUser = await db.user.findById(emp.userId, {
      password: 0,
      pushSubscriptions: 0,
      webPushSubscription: 0,
      subscription: 0,
      pushSubscription: 0,
    }).lean();
    if (linkedUser && linkedUser.status !== 'Inactive') {
      linkedUser.id = String(linkedUser._id);
      linkedUser.employeeId = String(emp._id);
      linkedUser.employeeCode = emp.employeeCode;
      linkedUser.onboardingStatus = emp.onboardingStatus;
      linkedUser.mustChangePin = Boolean(emp.mustChangePin);
      return {
        actorType: 'user',
        sessionUser: linkedUser,
        employee: formatEmployeeOutput(emp),
      };
    }
  }

  // Otherwise return dedicated Employee portal session
  const formattedEmp = formatEmployeeOutput(emp);
  return {
    actorType: 'employee',
    sessionUser: {
      _id: emp._id,
      id: String(emp._id),
      employeeId: String(emp._id),
      employeeCode: emp.employeeCode,
      name: emp.name,
      contactNumber: emp.contactNumber,
      avatarUrl: emp.imageUrl || '',
      role: 'employee',
      isEmployee: true,
      isActive: emp.isActive !== false,
      status: emp.isActive !== false ? 'Active' : 'Inactive',
      department: emp.positionId?.department || 'Staff',
      positionName: emp.positionId?.name || '',
      allowedCompanies: emp.allowedCompanies || [],
      onboardingStatus: emp.onboardingStatus,
      mustChangePin: Boolean(emp.mustChangePin),
    },
    employee: formattedEmp,
  };
}

module.exports = {
  isAdminUser,
  listPositions,
  createPosition,
  updatePosition,
  deletePosition,
  listEmployees,
  getEmployeeById,
  createEmployeeByAdmin,
  updateEmployeeByAdmin,
  reviewEmployeeOnboarding,
  deleteEmployee,
  syncExistingUsersToEmployees,
  getMyOnboardingProfile,
  saveOrSubmitMyOnboarding,
  changeMyPin,
  loginEmployeeWithMobileAndPin,
};
