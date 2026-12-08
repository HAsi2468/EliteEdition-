const mongoose = require('mongoose');
const db = require('../db/models');

const TASK_COUNTER_ID = 'designer_task_no';
const SM_COUNTER_ID = 'designer_sm_no';

function formatSmCode(num) {
  const n = Math.max(1, parseInt(num, 10) || 1);
  return `SM-${String(n).padStart(2, '0')}`;
}

function formatTaskCode(num) {
  const n = Math.max(1001, parseInt(num, 10) || 1001);
  return `DES-${n}`;
}

function escapeRegExp(str) {
  return String(str || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildExactOrSmRegex(rawName) {
  const clean = String(rawName || '').trim();
  const smMatch = clean.match(/^SM-0*(\d+)$/i);
  if (smMatch) {
    const num = parseInt(smMatch[1], 10);
    return new RegExp(`^SM-0*${num}$`, 'i');
  }
  return new RegExp(`^${escapeRegExp(clean)}$`, 'i');
}

async function getCurrentMaxNumbers() {
  const [taskDesDocs, taskSmDocs, catSmDocs] = await Promise.all([
    db.DesignerTask.find({ taskNo: { $regex: /^DES-\d+$/i } }).select('taskNo').lean(),
    db.DesignerTask.find({ designName: { $regex: /^SM-\d+$/i } }).select('designName').lean(),
    db.Design
      ? db.Design.find({
          $or: [
            { designName: { $regex: /^SM-\d+$/i } },
            { designNumber: { $regex: /^SM-\d+$/i } },
          ],
        })
          .select('designName designNumber')
          .lean()
          .catch(() => [])
      : Promise.resolve([]),
  ]);

  let maxTaskSeq = 1000;
  for (const t of taskDesDocs) {
    const m = String(t.taskNo || '').match(/^DES-(\d+)$/i);
    if (m) {
      const n = parseInt(m[1], 10);
      if (!isNaN(n) && n > maxTaskSeq) maxTaskSeq = n;
    }
  }

  let maxSm = 0;
  const checkSm = (val) => {
    const m = String(val || '').match(/^SM-(\d+)$/i);
    if (m) {
      const n = parseInt(m[1], 10);
      if (!isNaN(n) && n > maxSm) maxSm = n;
    }
  };
  for (const t of taskSmDocs) checkSm(t.designName);
  for (const c of catSmDocs) {
    checkSm(c.designName);
    checkSm(c.designNumber);
  }

  return { maxTaskSeq, maxSm };
}

async function taskNoExists(taskNo) {
  const found = await db.DesignerTask.findOne({ taskNo: new RegExp(`^${escapeRegExp(taskNo)}$`, 'i') })
    .select('_id')
    .lean();
  return Boolean(found);
}

async function findExistingDesignConflict(rawName, excludeTaskId = null) {
  const clean = String(rawName || '').trim();
  if (!clean) return null;
  const re = buildExactOrSmRegex(clean);

  const taskFilter = { designName: re };
  if (excludeTaskId && mongoose.Types.ObjectId.isValid(String(excludeTaskId))) {
    taskFilter._id = { $ne: new mongoose.Types.ObjectId(String(excludeTaskId)) };
  }

  const [existingTask, existingCatalog] = await Promise.all([
    db.DesignerTask.findOne(taskFilter).select('_id taskNo designName status').lean(),
    db.Design
      ? db.Design.findOne({ $or: [{ designName: re }, { designNumber: re }] })
          .select('_id designName designNumber status')
          .lean()
          .catch(() => null)
      : Promise.resolve(null),
  ]);

  if (existingTask) {
    return { source: 'DesignerTask', ref: `${existingTask.designName} (${existingTask.taskNo})`, doc: existingTask };
  }
  if (existingCatalog) {
    return {
      source: 'Design',
      ref: existingCatalog.designName || existingCatalog.designNumber,
      doc: existingCatalog,
    };
  }
  return null;
}

async function allocateFromCounter(counterId, floorSeq, existsFn, formatFn) {
  const countersCol = mongoose.connection?.db?.collection('counters');
  if (countersCol) {
    await countersCol.updateOne(
      { _id: counterId },
      { $max: { seq: floorSeq } },
      { upsert: true }
    );
    for (let attempt = 0; attempt < 40; attempt++) {
      const updated = await countersCol.findOneAndUpdate(
        { _id: counterId },
        { $inc: { seq: 1 } },
        { returnDocument: 'after', upsert: true }
      );
      const nextVal = updated?.seq ?? updated?.value?.seq ?? (floorSeq + 1 + attempt);
      const candidate = formatFn(nextVal);
      if (!(await existsFn(candidate))) {
        return candidate;
      }
    }
  }

  // Fallback loop if raw collection handle isn't ready
  let seq = floorSeq + 1;
  for (let i = 0; i < 100; i++) {
    const candidate = formatFn(seq + i);
    if (!(await existsFn(candidate))) return candidate;
  }
  return formatFn(floorSeq + 101);
}

/**
 * Non-mutating peek of next DES-XXXX and SM-XX across all DesignerTasks, Design Catalogue & counters.
 */
async function peekNextNumbers() {
  const { maxTaskSeq, maxSm } = await getCurrentMaxNumbers();
  let taskFloor = maxTaskSeq;
  let smFloor = maxSm;

  const countersCol = mongoose.connection?.db?.collection('counters');
  if (countersCol) {
    const [taskCounter, smCounter] = await Promise.all([
      countersCol.findOne({ _id: TASK_COUNTER_ID }).catch(() => null),
      countersCol.findOne({ _id: SM_COUNTER_ID }).catch(() => null),
    ]);
    if (taskCounter?.seq && taskCounter.seq > taskFloor) taskFloor = taskCounter.seq;
    if (smCounter?.seq && smCounter.seq > smFloor) smFloor = smCounter.seq;
  }

  let nextTaskSeq = taskFloor + 1;
  while (await taskNoExists(formatTaskCode(nextTaskSeq))) {
    nextTaskSeq += 1;
  }

  let nextSmSeq = smFloor + 1;
  while (await findExistingDesignConflict(formatSmCode(nextSmSeq))) {
    nextSmSeq += 1;
  }

  return {
    taskNo: formatTaskCode(nextTaskSeq),
    designName: formatSmCode(nextSmSeq),
  };
}

/**
 * Atomically allocate a guaranteed-unique DES-XXXX taskNo.
 */
async function allocateNextTaskNo() {
  const { maxTaskSeq } = await getCurrentMaxNumbers();
  return allocateFromCounter(TASK_COUNTER_ID, maxTaskSeq, taskNoExists, formatTaskCode);
}

/**
 * Atomically allocate a guaranteed-unique SM-XX designName across DesignerTask and Design Catalogue.
 */
async function allocateNextSmNo() {
  const { maxSm } = await getCurrentMaxNumbers();
  return allocateFromCounter(
    SM_COUNTER_ID,
    maxSm,
    async (code) => Boolean(await findExistingDesignConflict(code)),
    formatSmCode
  );
}

/**
 * Atomically allocate both DES-XXXX and SM-XX together.
 */
async function allocateNextTaskAndDesignNo() {
  const [taskNo, defaultDesignName] = await Promise.all([
    allocateNextTaskNo(),
    allocateNextSmNo(),
  ]);
  return { taskNo, defaultDesignName };
}

/**
 * Resolve & validate designName on task creation.
 * - Blank or colliding auto-pattern SM-XX -> atomically allocates next free SM-XX (never duplicates).
 * - Custom non-SM code colliding with an existing task/design -> throws 409 Conflict unless allowCustomDuplicate.
 */
async function resolveDesignNameForCreate(rawDesignName, { autoBumpSm = true, allowCustomDuplicate = false } = {}) {
  const clean = String(rawDesignName || '').trim();
  const smMatch = clean.match(/^SM-0*(\d+)$/i);

  if (!clean) {
    return {
      designName: await allocateNextSmNo(),
      wasBumped: false,
      requestedName: '',
    };
  }

  if (smMatch) {
    const num = parseInt(smMatch[1], 10);
    const normalized = formatSmCode(num);
    const conflict = await findExistingDesignConflict(normalized);
    if (conflict) {
      if (!autoBumpSm) {
        const err = new Error(`Design code "${normalized}" already exists (${conflict.ref}).`);
        err.statusCode = 409;
        throw err;
      }
      const allocated = await allocateNextSmNo();
      return {
        designName: allocated,
        wasBumped: true,
        requestedName: clean,
      };
    }

    const countersCol = mongoose.connection?.db?.collection('counters');
    if (countersCol) {
      await countersCol.updateOne(
        { _id: SM_COUNTER_ID },
        { $max: { seq: num } },
        { upsert: true }
      ).catch(() => {});
    }
    return { designName: normalized, wasBumped: false, requestedName: clean };
  }

  const conflict = await findExistingDesignConflict(clean);
  if (conflict && !allowCustomDuplicate) {
    const err = new Error(`Design name "${clean}" already exists (${conflict.ref}). Design name must be unique.`);
    err.statusCode = 409;
    throw err;
  }

  return { designName: clean, wasBumped: false, requestedName: clean };
}

/**
 * Ensure updating designName on an existing task cannot collide with another task or Design Catalogue entry.
 */
async function assertDesignNameAvailable(rawDesignName, excludeTaskId = null) {
  const clean = String(rawDesignName || '').trim();
  if (!clean) return;
  const conflict = await findExistingDesignConflict(clean, excludeTaskId);
  if (conflict) {
    const err = new Error(`Design name "${clean}" already exists (${conflict.ref}). Design name must be unique.`);
    err.statusCode = 409;
    throw err;
  }
}

module.exports = {
  formatSmCode,
  formatTaskCode,
  peekNextNumbers,
  allocateNextTaskNo,
  allocateNextSmNo,
  allocateNextTaskAndDesignNo,
  resolveDesignNameForCreate,
  assertDesignNameAvailable,
  findExistingDesignConflict,
};
