const mongoose = require('mongoose');
const db = require('../db/models');
const logger = require('../config/logger');
const { emitSocketEvent } = require('../utils/socketEmitHelper');
const { isTaskApproved, syncApprovedTaskToCatalog } = require('../services/designerCatalogSync.service');
const designerSequence = require('../services/designerSequence.service');
const TtlCache = require('../utils/ttlCache');

const designerTaskCache = new TtlCache({ maxEntries: 100, defaultTtlMs: 8000 });

/**
 * Notify assigned designers / colour matchers via their personal socket rooms.
 * Looks up users by name (designerName / colourMatches) and emits
 * `designer-task-assigned` to each found user's personal room.
 */
const notifyAssignedUsers = async (req, task, isNew = true) => {
  try {
    const io = (req && req.app && (req.app.get('io') || req.app.get('socketio'))) || global.io;
    if (!io) return;

    // Collect all assigned people names
    const allNames = [
      ...(Array.isArray(task.designers) ? task.designers : []),
      ...(Array.isArray(task.colourMatches) ? task.colourMatches : []),
      ...(task.designerName ? task.designerName.split(',').map(s => s.trim()) : []),
      ...(task.colourMatching ? task.colourMatching.split(',').map(s => s.trim()) : []),
    ].filter(Boolean).map(n => n.trim()).filter(n => n.length > 1);

    const uniqueNames = [...new Set(allNames)];
    if (!uniqueNames.length) return;

    // Build OR conditions to find matching users by name or username
    const orConds = uniqueNames.map(name => ({
      $or: [
        { name: { $regex: new RegExp(name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') } },
        { username: { $regex: new RegExp(name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') } },
        { designerName: { $regex: new RegExp(name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') } },
      ]
    }));

    const matchedUsers = await db.User.find({ $or: orConds.flatMap(c => c.$or) }).select('_id name').lean();

    const payload = {
      taskId: task._id,
      taskNo: task.taskNo || '',
      designName: task.designName || task.title || 'New Design',
      fabricName: task.fabricName || (Array.isArray(task.fabrics) ? task.fabrics.join(', ') : '') || '',
      priority: task.priority || 'Medium',
      isNew,
      createdByName: task.createdByName || 'Admin',
      date: task.date || new Date().toISOString().split('T')[0],
    };

    matchedUsers.forEach(user => {
      io.to(`user_${user._id}`).emit('designer-task-assigned', payload);
      logger.info(`[NotifyDesigner] Sent to user_${user._id} (${user.name}) — Task ${payload.taskNo}`);
    });
  } catch (err) {
    logger.warn('[notifyAssignedUsers] Failed:', err.message);
  }
};

/**
 * Detect media type from URL (image vs video vs generic link)
 */
const detectLinkType = (url = '') => {
  if (!url || typeof url !== 'string') return 'link';
  const u = url.trim().toLowerCase();
  if (
    u.endsWith('.mp4') ||
    u.endsWith('.webm') ||
    u.endsWith('.mov') ||
    u.endsWith('.m4v') ||
    u.endsWith('.ogg') ||
    u.includes('youtube.com/watch') ||
    u.includes('youtu.be/') ||
    u.includes('youtube.com/shorts') ||
    u.includes('vimeo.com/') ||
    u.includes('/drive.google.com/file/d/') && (u.includes('video') || u.includes('preview'))
  ) {
    return 'video';
  }
  if (
    u.endsWith('.jpg') ||
    u.endsWith('.jpeg') ||
    u.endsWith('.png') ||
    u.endsWith('.webp') ||
    u.endsWith('.gif') ||
    u.endsWith('.svg') ||
    u.includes('drive.google.com/uc?id=') ||
    u.includes('r2.dev/')
  ) {
    return 'image';
  }
  return 'link';
};

/**
 * Helper to construct robust multi-token matching conditions for an assigned user
 * Matches full name, first name, last name, designer tag in designers array and colourMatches array
 */
const buildAssignedUserOrConditions = (rawUserStr) => {
  if (!rawUserStr || rawUserStr === 'All' || rawUserStr === '__NO_NAME_ASSIGNED__') return [];
  const rawParts = rawUserStr.trim().split(/[\s,._-]+/).filter(t => t && t.length >= 2);
  const tokens = Array.from(new Set([
    rawUserStr.trim(),
    ...rawParts
  ]));

  const orArr = [];
  tokens.forEach(tok => {
    const esc = tok.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const reg = new RegExp(esc, 'i');
    orArr.push(
      { designerName: { $regex: reg } },
      { designers: { $regex: reg } },
      { designers: tok },
      { colourMatching: { $regex: reg } },
      { colourMatches: { $regex: reg } },
      { colourMatches: tok },
      { createdBy: { $regex: reg } },
      { createdByName: { $regex: reg } }
    );
  });
  return orArr;
};

/**
 * Helper to generate next unique task number (e.g. DES-1001, DES-1002)
 */
const getNextTaskNo = async () => designerSequence.allocateNextTaskNo();

/**
 * Peek next available DES-XXXX and SM-XX across all tasks & Design Catalogue.
 */
const getNextDesignNumbers = async (req, res) => {
  try {
    const next = await designerSequence.peekNextNumbers();
    return res.json({ success: true, data: next });
  } catch (err) {
    logger.error('getNextDesignNumbers error: %o', err);
    return res.status(500).json({ error: err.message || 'Failed to compute next design numbers' });
  }
};

/**
 * Create a new designer task (from Admin)
 */
const createDesignerTask = async (req, res) => {
  try {
    if (req.user && req.user.role !== 'admin' && !req.user.isMainAdmin) {
      const perms = req.user.permissions || [];
      const allowed =
        req.user.canInputNewDesign ||
        req.user.canCreateDesigns ||
        perms.includes('input_new_design') ||
        perms.includes('jobcards_sample') ||
        perms.includes('designer_screen') ||
        perms.includes('designer_module') ||
        perms.includes('jobcards_catalogue') ||
        perms.includes('jobcards');
      if (!allowed) {
        return res.status(403).json({ error: 'Access denied: You do not have permission to input new designs.' });
      }
    }

    const body = { ...req.body };

    const rawRequestedDesignName = (body.designName && String(body.designName).trim()) || (body.title && String(body.title).trim()) || '';
    const designNameRes = await designerSequence.resolveDesignNameForCreate(rawRequestedDesignName, {
      autoBumpSm: body.autoBumpSm !== false,
      allowCustomDuplicate: Boolean(body.allowCustomDuplicate),
    });
    body.designName = designNameRes.designName;

    if (!body.taskNo) {
      body.taskNo = await getNextTaskNo();
    } else {
      const existing = await db.DesignerTask.findOne({ taskNo: body.taskNo }).lean();
      if (existing) {
        body.taskNo = await getNextTaskNo();
      }
    }

    // Handle multiple fabrics, designers, colour matches
    if (Array.isArray(body.fabrics)) {
      body.fabricName = body.fabrics.filter(Boolean).join(', ');
    } else if (body.fabricName) {
      body.fabrics = body.fabricName.split(',').map(s => s.trim()).filter(Boolean);
    }

    if (Array.isArray(body.designers)) {
      body.designerName = body.designers.filter(Boolean).join(', ');
    } else if (body.designerName) {
      body.designers = body.designerName.split(',').map(s => s.trim()).filter(Boolean);
    }

    if (Array.isArray(body.colourMatches)) {
      body.colourMatching = body.colourMatches.filter(Boolean).join(', ');
    } else if (body.colourMatching) {
      body.colourMatches = body.colourMatching.split(',').map(s => s.trim()).filter(Boolean);
    }

    if (Array.isArray(body.parties)) {
      body.parties = body.parties.map(p => String(p).trim()).filter(Boolean);
      body.party = body.parties[0] || '';
    } else if (body.party) {
      body.parties = [body.party.trim()];
    }

    // Default date to today (YYYY-MM-DD)
    if (!body.date) {
      body.date = new Date().toISOString().split('T')[0];
    }

    // Detect link type
    if (body.sampleLink) {
      body.sampleLinkType = detectLinkType(body.sampleLink);
    }

    const creatorName = req.user?.name || req.headers['x-user-name'] || body.createdByName || 'Admin';
    const creatorId = req.user?._id || req.headers['x-user-id'] || body.createdById || '';
    body.createdByName = creatorName;
    body.createdById = String(creatorId);

    const initialStage = body.status || 'New';
    body.status = initialStage;
    body.stageHistory = [
      {
        stage: initialStage,
        updatedBy: String(creatorId),
        updatedByName: creatorName,
        updatedAt: new Date(),
        note: body.notes ? `Created: ${body.notes.slice(0, 100)}` : 'Design task created from Admin',
        outputImage: body.sampleImage || '',
        outputLink: body.sampleLink || '',
      },
    ];

    let task = null;
    for (let attempt = 0; attempt < 4; attempt++) {
      try {
        task = await db.DesignerTask.create(body);
        break;
      } catch (createErr) {
        if (createErr?.code === 11000 && attempt < 3) {
          body.taskNo = await getNextTaskNo();
          if (/^SM-\d+$/i.test(body.designName)) {
            body.designName = await designerSequence.allocateNextSmNo();
          }
          continue;
        }
        throw createErr;
      }
    }

    const catalogSync = isTaskApproved(task)
      ? await syncApprovedTaskToCatalog({ req, task, source: 'task_create_approved' })
      : { synced: false };

    emitSocketEvent(req, 'designer-task-created', task);
    designerTaskCache.clear();

    // Notify each assigned designer / colour matcher individually
    notifyAssignedUsers(req, task, true);

    return res.status(201).json({
      success: true,
      data: task,
      bumpedFrom: designNameRes.wasBumped ? designNameRes.requestedName : null,
      catalogSynced: Boolean(catalogSync?.synced),
      catalogDesignId: task.catalogDesignId || '',
    });
  } catch (err) {
    logger.error('createDesignerTask error: %o', err);
    return res.status(err.statusCode || 500).json({ error: err.message || 'Failed to create designer task' });
  }
};

/**
 * Get designer tasks with multi-filter history support
 */
const getDesignerTasks = async (req, res) => {
  try {
    const {
      date,
      startDate,
      endDate,
      designerName,
      colourMatching,
      fabricName,
      priority,
      status,
      drowDesignStatus,
      colourMatchingStatus,
      stage3Status,
      finalDesignStatus,
      search,
      sortBy = 'createdAt',
      sortOrder = 'desc',
      limit = 200,
    } = req.query;

    const filter = {};

    // Single Date or Date Range filter
    if (date && date.trim()) {
      filter.date = date.trim();
    } else if (startDate || endDate) {
      filter.date = {};
      if (startDate && startDate.trim()) filter.date.$gte = startDate.trim();
      if (endDate && endDate.trim()) filter.date.$lte = endDate.trim();
    }

    const andConditions = [];

    // Assigned User filter (matches if user is in Designer OR in Colour Matching)
    const activeAssignedUser = (req.query.assignedUser || req.query.assignedName || '').trim();
    if (activeAssignedUser === '__NO_NAME_ASSIGNED__') {
      const perms = req.user?.permissions || [];
      const hasAccess = req.user?.role === 'admin' ||
        req.user?.isMainAdmin ||
        perms.includes('jobcards_sample') ||
        perms.includes('designer_screen') ||
        perms.includes('designer_module') ||
        perms.includes('jobcards_catalogue') ||
        perms.includes('jobcards') ||
        req.user?.canInputNewDesign ||
        req.user?.canCreateDesigns;
      if (!hasAccess) {
        return res.status(200).json({ success: true, count: 0, total: 0, data: [] });
      }
    }

    if (activeAssignedUser && activeAssignedUser !== 'All') {
      const userOrs = buildAssignedUserOrConditions(activeAssignedUser);
      if (userOrs.length > 0) {
        andConditions.push({ $or: userOrs });
      }
    } else {
      // Designer filter (matches designerName string or designers array)
      if (designerName && designerName.trim() && designerName !== 'All') {
        const esc = designerName.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const reg = new RegExp(esc, 'i');
        andConditions.push({
          $or: [
            { designerName: { $regex: reg } },
            { designers: { $in: [new RegExp(`^${esc}$`, 'i'), reg] } },
            { designers: designerName.trim() },
          ],
        });
      }

      // Colour Matching filter (matches colourMatching string or colourMatches array)
      if (colourMatching && colourMatching.trim() && colourMatching !== 'All') {
        const esc = colourMatching.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const reg = new RegExp(esc, 'i');
        andConditions.push({
          $or: [
            { colourMatching: { $regex: reg } },
            { colourMatches: { $in: [new RegExp(`^${esc}$`, 'i'), reg] } },
            { colourMatches: colourMatching.trim() },
          ],
        });
      }
    }

    // Fabric filter (matches fabricName string or fabrics array)
    if (fabricName && fabricName.trim() && fabricName !== 'All') {
      const esc = fabricName.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const reg = new RegExp(esc, 'i');
      andConditions.push({
        $or: [
          { fabricName: { $regex: reg } },
          { fabrics: { $in: [new RegExp(`^${esc}$`, 'i'), reg] } },
          { fabrics: fabricName.trim() },
        ],
      });
    }

    // Priority filter
    if (priority && priority.trim() && priority !== 'All') {
      filter.priority = priority.trim();
    }

    // Overall Status / Stage filter
    if (status && status.trim() && status !== 'All') {
      filter.status = status.trim();
    }

    // ─── Granular Workflow Status Filters ────────────────────────
    if (drowDesignStatus && drowDesignStatus.trim() && drowDesignStatus !== 'All') {
      filter.drowDesignStatus = drowDesignStatus.trim();
    }
    if (colourMatchingStatus && colourMatchingStatus.trim() && colourMatchingStatus !== 'All') {
      filter.colourMatchingStatus = colourMatchingStatus.trim();
    }
    if (stage3Status && stage3Status.trim() && stage3Status !== 'All') {
      filter.stage3Status = stage3Status.trim();
    }
    if (finalDesignStatus && finalDesignStatus.trim() && finalDesignStatus !== 'All') {
      filter.finalDesignStatus = finalDesignStatus.trim();
    }

    // Text search filter
    if (search && search.trim()) {
      const q = search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      andConditions.push({
        $or: [
          { taskNo: { $regex: q, $options: 'i' } },
          { designName: { $regex: q, $options: 'i' } },
          { designerName: { $regex: q, $options: 'i' } },
          { fabricName: { $regex: q, $options: 'i' } },
          { colourMatching: { $regex: q, $options: 'i' } },
          { drowDesignStatus: { $regex: q, $options: 'i' } },
          { colourMatchingStatus: { $regex: q, $options: 'i' } },
          { finalDesignStatus: { $regex: q, $options: 'i' } },
          { notes: { $regex: q, $options: 'i' } },
        ],
      });
    }

    if (andConditions.length > 0) {
      filter.$and = andConditions;
    }

    const sort = {};
    sort[sortBy] = sortOrder === 'asc' ? 1 : -1;

    const listCacheKey = `tasks:${req.user?.role || ''}:${req.user?._id || ''}:${req.originalUrl}`;
    const payload = await designerTaskCache.withCache(listCacheKey, 8000, async () => {
      const tasks = await db.DesignerTask.find(filter)
        .sort(sort)
        .limit(parseInt(limit, 10) || 500)
        .lean();

      return {
        success: true,
        count: tasks.length,
        data: tasks,
      };
    });

    return res.status(200).json(payload);
  } catch (err) {
    logger.error('getDesignerTasks error: %o', err);
    return res.status(500).json({ error: err.message || 'Failed to fetch designer tasks' });
  }
};

/**
 * Get single task detail with full history
 */
const getDesignerTaskById = async (req, res) => {
  try {
    const { id } = req.params;
    let task = null;
    if (mongoose.Types.ObjectId.isValid(id)) {
      task = await db.DesignerTask.findById(id).lean();
    }
    if (!task) {
      task = await db.DesignerTask.findOne({ taskNo: id }).lean();
    }
    if (!task) {
      return res.status(404).json({ error: 'Designer task not found' });
    }
    return res.status(200).json({ success: true, data: task });
  } catch (err) {
    logger.error('getDesignerTaskById error: %o', err);
    return res.status(500).json({ error: err.message || 'Failed to fetch task' });
  }
};

/**
 * Update task attributes
 */
const updateDesignerTask = async (req, res) => {
  try {
    const { id } = req.params;
    const body = { ...req.body };
    delete body._id;
    delete body.id;

    let task = await db.DesignerTask.findById(id);
    if (!task) {
      task = await db.DesignerTask.findOne({ taskNo: id });
    }
    if (!task) {
      return res.status(404).json({ error: 'Designer task not found' });
    }

    const editorName = req.user?.name || req.headers['x-user-name'] || 'Admin';
    const editorId = req.user?._id || req.headers['x-user-id'] || '';

    if (
      body.designName !== undefined &&
      String(body.designName).trim() &&
      String(body.designName).trim().toLowerCase() !== String(task.designName || '').trim().toLowerCase()
    ) {
      await designerSequence.assertDesignNameAvailable(body.designName, task._id);
      body.designName = String(body.designName).trim();
    }

    // Handle multiple fabrics, designers, colour matches
    if (Array.isArray(body.fabrics)) {
      body.fabricName = body.fabrics.filter(Boolean).join(', ');
    } else if (body.fabricName !== undefined) {
      body.fabrics = body.fabricName ? body.fabricName.split(',').map(s => s.trim()).filter(Boolean) : [];
    }

    if (Array.isArray(body.designers)) {
      body.designerName = body.designers.filter(Boolean).join(', ');
    } else if (body.designerName !== undefined) {
      body.designers = body.designerName ? body.designerName.split(',').map(s => s.trim()).filter(Boolean) : [];
    }

    if (Array.isArray(body.colourMatches)) {
      body.colourMatching = body.colourMatches.filter(Boolean).join(', ');
    } else if (body.colourMatching !== undefined) {
      body.colourMatches = body.colourMatching ? body.colourMatching.split(',').map(s => s.trim()).filter(Boolean) : [];
    }

    if (Array.isArray(body.parties)) {
      body.parties = body.parties.map(p => String(p).trim()).filter(Boolean);
      body.party = body.parties[0] || '';
    } else if (body.party !== undefined) {
      body.parties = body.party ? [body.party.trim()] : [];
    }

    // If status changed, record in stageHistory
    if (body.status && body.status !== task.status) {
      task.stageHistory.push({
        stage: body.status,
        updatedBy: String(editorId),
        updatedByName: editorName,
        updatedAt: new Date(),
        note: body.stageNote || `Stage changed to ${body.status}`,
        outputImage: body.outputImage || task.outputImage || '',
        outputLink: body.outputLink || task.outputLink || '',
      });
      task.status = body.status;
    }

    // Handle updates to workflow status images
    if (Array.isArray(body.newOutputImages) && body.newOutputImages.length > 0) {
      task.outputImages = Array.from(new Set([...(task.outputImages || []), ...body.newOutputImages]));
      if (!task.outputImage && body.newOutputImages.length > 0) {
        task.outputImage = body.newOutputImages[0];
      }
    }
    if (Array.isArray(body.newDrowImages) && body.newDrowImages.length > 0) {
      task.drowDesignImages = Array.from(new Set([...(task.drowDesignImages || []), ...body.newDrowImages]));
    }
    if (Array.isArray(body.newColourMatchingImages) && body.newColourMatchingImages.length > 0) {
      task.colourMatchingImages = Array.from(new Set([...(task.colourMatchingImages || []), ...body.newColourMatchingImages]));
    }
    if (Array.isArray(body.newFinalDesignImages) && body.newFinalDesignImages.length > 0) {
      task.finalDesignImages = Array.from(new Set([...(task.finalDesignImages || []), ...body.newFinalDesignImages]));
    }

    if (body.sampleLink) {
      body.sampleLinkType = detectLinkType(body.sampleLink);
    }

    // Capture previous designers to detect newly assigned ones
    const prevDesigners = new Set([
      ...(task.designers || []),
      ...(task.designerName ? task.designerName.split(',').map(s => s.trim()) : []),
      ...(task.colourMatches || []),
      ...(task.colourMatching ? task.colourMatching.split(',').map(s => s.trim()) : []),
    ].map(n => n.trim().toLowerCase()));

    // If a new comment or updated note was sent, record in comments and stageHistory
    const incomingComment = body.newComment || (body.notes !== undefined && body.notes.trim() && body.notes.trim() !== (task.notes || '').trim() ? body.notes : null);
    if (incomingComment && typeof incomingComment === 'string' && incomingComment.trim()) {
      const cleanComment = incomingComment.trim();
      const authorRole = req.body.authorRole || req.user?.role || req.headers['x-user-role'] || 'User';
      if (!Array.isArray(task.comments)) {
        task.comments = [];
      }
      task.comments.push({
        text: cleanComment,
        authorId: String(editorId),
        authorName: editorName,
        authorRole,
        createdAt: new Date(),
      });
      if (!Array.isArray(task.stageHistory)) {
        task.stageHistory = [];
      }
      task.stageHistory.push({
        category: 'comment',
        statusType: 'Comment',
        stage: 'Comment Added',
        updatedBy: String(editorId),
        updatedByName: editorName,
        updatedAt: new Date(),
        note: cleanComment,
      });
      body.notes = cleanComment;
    }

    const safeBody = { ...body };
    delete safeBody._id;
    delete safeBody.stageHistory;
    delete safeBody.comments;
    Object.assign(task, safeBody);
    const fnUpper = String(task.finalDesignStatus || '').trim().toUpperCase();
    if (fnUpper === 'APPROVED' || fnUpper === 'APPROVED SAMPLE') {
      task.status = 'Approved';
    } else if (fnUpper.startsWith('REJECT')) {
      task.status = 'Revision Requested';
    }
    await task.save();
    designerTaskCache.clear();

    const catalogSync = isTaskApproved(task)
      ? await syncApprovedTaskToCatalog({ req, task, source: 'task_update_approved' })
      : { synced: false };

    emitSocketEvent(req, 'designer-task-updated', task);

    // Check if new designers were added — notify only newly assigned people
    const newDesigners = [
      ...(Array.isArray(body.designers) ? body.designers : []),
      ...(Array.isArray(body.colourMatches) ? body.colourMatches : []),
    ].filter(n => n && !prevDesigners.has(n.trim().toLowerCase()));

    if (newDesigners.length > 0) {
      // Build a partial task object with only new assignees for targeted notification
      const notifyTask = {
        ...task.toObject(),
        designers: newDesigners,
        colourMatches: newDesigners,
        designerName: newDesigners.join(', '),
        colourMatching: newDesigners.join(', '),
      };
      notifyAssignedUsers(req, notifyTask, false);
    }

    return res.status(200).json({
      success: true,
      data: task,
      catalogSynced: Boolean(catalogSync?.synced),
      catalogCreated: Boolean(catalogSync?.created),
      catalogDesignId: task.catalogDesignId || '',
    });
  } catch (err) {
    logger.error('updateDesignerTask error: %o', err);
    return res.status(err.statusCode || 500).json({ error: err.message || 'Failed to update designer task' });
  }
};

/**
 * Add a comment to designer task with author & timestamp history
 */
const addTaskComment = async (req, res) => {
  try {
    const { id } = req.params;
    const text = (req.body.text || req.body.comment || req.body.notes || '').trim();
    if (!text) {
      return res.status(400).json({ error: 'Comment text cannot be empty' });
    }

    let task = await db.DesignerTask.findById(id);
    if (!task) {
      task = await db.DesignerTask.findOne({ taskNo: id });
    }
    if (!task) {
      return res.status(404).json({ error: 'Designer task not found' });
    }

    const authorName = req.body.authorName || req.user?.name || req.headers['x-user-name'] || 'Admin';
    const authorId = req.body.authorId || req.user?._id || req.headers['x-user-id'] || '';
    const authorRole = req.body.authorRole || req.user?.role || req.headers['x-user-role'] || 'User';
    const images = Array.isArray(req.body.images) ? req.body.images.filter(Boolean) : [];

    const newComment = {
      text,
      authorId: String(authorId),
      authorName,
      authorRole,
      images,
      createdAt: new Date(),
    };

    if (!Array.isArray(task.comments)) {
      task.comments = [];
    }
    task.comments.push(newComment);

    if (images.length > 0) {
      if (!Array.isArray(task.outputImages)) {
        task.outputImages = [];
      }
      task.outputImages = Array.from(new Set([...task.outputImages, ...images]));
      if (!task.outputImage && task.outputImages.length > 0) {
        task.outputImage = task.outputImages[0];
      }
    }

    if (!Array.isArray(task.stageHistory)) {
      task.stageHistory = [];
    }
    task.stageHistory.push({
      category: 'comment',
      statusType: 'Comment',
      stage: 'Comment Added',
      updatedBy: String(authorId),
      updatedByName: authorName,
      updatedAt: new Date(),
      note: text,
      images,
    });

    task.notes = text;
    await task.save();
    designerTaskCache.clear();

    emitSocketEvent(req, 'designer-task-updated', task);

    return res.status(200).json({
      success: true,
      data: task,
      comment: newComment,
    });
  } catch (err) {
    logger.error('addTaskComment error: %o', err);
    return res.status(500).json({ error: err.message || 'Failed to add comment' });
  }
};

/**
 * Update task stage or specific workflow status with multi-image support
 */
const updateTaskStage = async (req, res) => {
  try {
    const { id } = req.params;
    const {
      stage,
      statusValue,
      category = 'general', // 'drow_design' | 'colour_matching' | 'final_design' | 'general'
      statusType = '',      // 'DROW DESIGN STATUS' | 'COLOUR MATCHING STATUS' | 'FINAL DESIGN STATUS'
      images = [],          // Array of Cloudflare R2 image URLs
      note = '',
      outputImage = '',
      outputLink = '',
    } = req.body;

    const targetStage = (statusValue || stage || '').trim();
    if (!targetStage && (!images || images.length === 0)) {
      return res.status(400).json({ error: 'Stage, status value, or image upload is required' });
    }

    let task = await db.DesignerTask.findById(id);
    if (!task) {
      task = await db.DesignerTask.findOne({ taskNo: id });
    }
    if (!task) {
      return res.status(404).json({ error: 'Designer task not found' });
    }

    const editorName = req.user?.name || req.headers['x-user-name'] || 'Designer';
    const editorId = req.user?._id || req.headers['x-user-id'] || '';

    // Collect array of incoming R2 images
    const incomingImages = Array.isArray(images)
      ? images.filter(Boolean)
      : (outputImage ? [outputImage] : []);

    let detectedCategory = category;
    let detectedStatusType = statusType;

    // Detect category if not explicitly given
    if (!detectedCategory || detectedCategory === 'general') {
      const stageUpper = String(targetStage || '').toUpperCase();
      if (['START DESIGN', 'START WORKING', 'DROW FINAL SAMPLE'].includes(stageUpper)) {
        detectedCategory = 'drow_design';
        detectedStatusType = 'DROW DESIGN STATUS';
      } else if (['COLOUR PANTON', 'CM FINAL SAMPLE'].includes(stageUpper)) {
        detectedCategory = 'colour_matching';
        detectedStatusType = 'COLOUR MATCHING STATUS';
      } else if (['HOLD', 'CONTINUE'].includes(stageUpper)) {
        detectedCategory = 'stage_3';
        detectedStatusType = '3. STAGE 3 STATUS';
      } else if (['REJECT', 'APPROVED', 'REJECT SAMPLE DROWNING', 'REJECT SAMPLE FOR C.M.', 'APPROVED SAMPLE'].includes(stageUpper)) {
        detectedCategory = 'final_design';
        detectedStatusType = '4. FINAL APPROVAL STATUS';
      }
    }

    // 1. Drow Design Status ('Start Design' | 'Final Sample')
    if (detectedCategory === 'drow_design' || (detectedStatusType && detectedStatusType.toUpperCase().includes('DROW'))) {
      if (targetStage) task.drowDesignStatus = targetStage;
      if (incomingImages.length > 0) {
        task.drowDesignImages = Array.from(new Set([...(task.drowDesignImages || []), ...incomingImages]));
      }
      // Clear blocking downstream/hold states when actively working on or restarting Drow stage
      if (String(task.finalDesignStatus || '').trim().toLowerCase().startsWith('reject') || task.status === 'Revision Requested') {
        task.finalDesignStatus = '';
      } else if (String(task.finalDesignStatus || '').trim().toLowerCase().startsWith('approved') || task.status === 'Approved') {
        task.finalDesignStatus = '';
      }
      if (task.stage3Status === 'Hold') {
        task.stage3Status = '';
      }
      if (targetStage === 'Start Design' || targetStage === 'START WORKING') {
        task.colourMatchingStatus = '';
      }
      task.status = 'In Progress';
    }

    // 2. Colour Matching Status ('Start Design' | 'Final Sample')
    if (detectedCategory === 'colour_matching' || (detectedStatusType && (detectedStatusType.toUpperCase().includes('COLOUR') || detectedStatusType.toUpperCase().includes('COLOR')))) {
      if (targetStage) task.colourMatchingStatus = targetStage;
      if (incomingImages.length > 0) {
        task.colourMatchingImages = Array.from(new Set([...(task.colourMatchingImages || []), ...incomingImages]));
      }
      if (String(task.finalDesignStatus || '').trim().toLowerCase().startsWith('reject') || String(task.finalDesignStatus || '').trim().toLowerCase().startsWith('approved')) {
        task.finalDesignStatus = '';
      }
      if (task.stage3Status === 'Hold') {
        task.stage3Status = '';
      }
      task.status = 'Colour Matching';
    }

    // 3. Stage 3 Status ('Hold' | 'Continue')
    if (detectedCategory === 'stage_3' || detectedCategory === 'stage3' || (detectedStatusType && (detectedStatusType.toUpperCase().includes('STAGE 3') || detectedStatusType.toUpperCase().includes('STAGE3') || detectedStatusType.toUpperCase().includes('GATE') || detectedStatusType.toUpperCase().includes('HOLD') || detectedStatusType.toUpperCase().includes('CONTINUE')))) {
      const stageLower = String(targetStage || '').trim().toLowerCase();
      if (stageLower === 'continue') {
        // Resuming from Hold clears active Hold lock while preserving 'Continue' in stageHistory
        task.stage3Status = '';
        if (task.status !== 'Approved') {
          if (task.colourMatchingStatus) task.status = 'Colour Matching';
          else if (task.drowDesignStatus) task.status = 'In Progress';
          else task.status = 'New';
        }
      } else if (targetStage) {
        task.stage3Status = targetStage;
      }
      if (incomingImages.length > 0) {
        task.stage3Images = Array.from(new Set([...(task.stage3Images || []), ...incomingImages]));
      }
    }

    // 4. Final Design / Stage 4 Status ('Reject' | 'Approved')
    if (detectedCategory === 'final_design' || detectedCategory === 'stage_4' || detectedCategory === 'stage4' || (detectedStatusType && (detectedStatusType.toUpperCase().includes('FINAL') || detectedStatusType.toUpperCase().includes('STAGE 4') || detectedStatusType.toUpperCase().includes('APPROVAL')))) {
      if (targetStage) task.finalDesignStatus = targetStage;
      if (incomingImages.length > 0) {
        task.finalDesignImages = Array.from(new Set([...(task.finalDesignImages || []), ...incomingImages]));
      }
      const stageUpper = String(targetStage).toUpperCase();
      if (stageUpper === 'APPROVED' || stageUpper === 'APPROVED SAMPLE') {
        if (task.stage3Status === 'Hold') {
          task.stage3Status = '';
        }
        task.status = 'Approved';
      } else if (stageUpper.startsWith('REJECT')) {
        task.status = 'Revision Requested';
      }
    }

    // Always update overall output image/link if new images provided
    if (incomingImages.length > 0) {
      task.outputImage = incomingImages[0];
      task.outputImages = Array.from(new Set([...(task.outputImages || []), ...incomingImages]));
    } else if (outputImage) {
      task.outputImage = outputImage;
      task.outputImages = Array.from(new Set([...(task.outputImages || []), outputImage]));
    }
    if (outputLink) task.outputLink = outputLink;

    // Add to complete stage audit trail
    task.stageHistory.push({
      category: detectedCategory || 'general',
      statusType: detectedStatusType || '',
      stage: targetStage || 'Image Update',
      images: incomingImages,
      outputImage: incomingImages[0] || outputImage || task.outputImage || '',
      outputLink: outputLink || task.outputLink || '',
      note: note || (targetStage ? `Status updated to "${targetStage}"` : `Uploaded ${incomingImages.length} image(s)`),
      updatedBy: String(editorId),
      updatedByName: editorName,
      updatedAt: new Date(),
    });

    await task.save();
    designerTaskCache.clear();

    const catalogSync = isTaskApproved(task)
      ? await syncApprovedTaskToCatalog({ req, task, source: 'task_stage_approved' })
      : { synced: false };

    emitSocketEvent(req, 'designer-task-updated', task);

    return res.status(200).json({
      success: true,
      data: task,
      catalogSynced: Boolean(catalogSync?.synced),
      catalogCreated: Boolean(catalogSync?.created),
      catalogDesignId: task.catalogDesignId || '',
    });
  } catch (err) {
    logger.error('updateTaskStage error: %o', err);
    return res.status(500).json({ error: err.message || 'Failed to update task stage' });
  }
};

/**
 * Delete designer task
 */
const deleteDesignerTask = async (req, res) => {
  try {
    const { id } = req.params;
    const isObjId = mongoose.Types.ObjectId.isValid(id);
    const deleted = isObjId
      ? await db.DesignerTask.findByIdAndDelete(id)
      : await db.DesignerTask.findOneAndDelete({ taskNo: id });
    if (!deleted) {
      return res.status(404).json({ error: 'Designer task not found' });
    }

    emitSocketEvent(req, 'designer-task-deleted', { id: String(deleted._id), taskNo: deleted.taskNo });
    designerTaskCache.clear();

    return res.status(200).json({ success: true, message: 'Designer task deleted successfully' });
  } catch (err) {
    logger.error('deleteDesignerTask error: %o', err);
    return res.status(500).json({ error: err.message || 'Failed to delete designer task' });
  }
};

/**
 * Get dashboard stats for designer module
 */
const getDesignerStats = async (req, res) => {
  try {
    const { assignedUser, assignedName, designerName } = req.query;
    const matchStage = {};
    const activeAssigned = (assignedUser || assignedName || '').trim();

    if (activeAssigned === '__NO_NAME_ASSIGNED__') {
      return res.status(200).json({
        success: true,
        data: {
          total: 0, new: 0, assigned: 0, inProgress: 0, colourMatching: 0, sampleReady: 0, revision: 0, approved: 0, cancelled: 0,
          drowStatus: {}, colourMatchingStatus: {}, finalDesignStatus: {}
        }
      });
    }

    if (activeAssigned && activeAssigned !== 'All') {
      const userOrs = buildAssignedUserOrConditions(activeAssigned);
      if (userOrs.length > 0) {
        matchStage.$or = userOrs;
      }
    } else if (designerName && designerName.trim() && designerName !== 'All') {
      const esc = designerName.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const reg = new RegExp(esc, 'i');
      matchStage.$or = [
        { designerName: { $regex: reg } },
        { designers: { $in: [new RegExp(`^${esc}$`, 'i'), reg] } },
        { designers: designerName.trim() },
      ];
    }

    const pipeline = Object.keys(matchStage).length > 0 ? [{ $match: matchStage }] : [];
    const statsCacheKey = `stats:${req.user?.role || ''}:${req.user?._id || ''}:${req.originalUrl}`;

    const statsData = await designerTaskCache.withCache(statsCacheKey, 8000, async () => {
      const [statusStats, priorityStats, drowStats, cmStats, finalStats, totalCount] = await Promise.all([
        db.DesignerTask.aggregate([
          ...pipeline,
          { $group: { _id: '$status', count: { $sum: 1 } } },
        ]),
        db.DesignerTask.aggregate([
          ...pipeline,
          { $group: { _id: '$priority', count: { $sum: 1 } } },
        ]),
        db.DesignerTask.aggregate([
          ...pipeline,
          { $group: { _id: '$drowDesignStatus', count: { $sum: 1 } } },
        ]),
        db.DesignerTask.aggregate([
          ...pipeline,
          { $group: { _id: '$colourMatchingStatus', count: { $sum: 1 } } },
        ]),
        db.DesignerTask.aggregate([
          ...pipeline,
          { $group: { _id: '$finalDesignStatus', count: { $sum: 1 } } },
        ]),
        db.DesignerTask.countDocuments(matchStage),
      ]);

      const statusMap = {};
      statusStats.forEach(s => { statusMap[s._id] = s.count; });

      const priorityMap = {};
      priorityStats.forEach(p => { priorityMap[p._id] = p.count; });

      const drowMap = {};
      drowStats.forEach(d => { if (d._id) drowMap[d._id] = d.count; });

      const cmMap = {};
      cmStats.forEach(c => { if (c._id) cmMap[c._id] = c.count; });

      const finalMap = {};
      finalStats.forEach(f => { if (f._id) finalMap[f._id] = f.count; });

      return {
        total: totalCount,
        new: statusMap['New'] || 0,
        assigned: statusMap['Assigned'] || 0,
        inProgress: statusMap['In Progress'] || 0,
        colourMatching: statusMap['Colour Matching'] || 0,
        sampleReady: statusMap['Sample Proof Ready'] || 0,
        revision: statusMap['Revision Requested'] || 0,
        approved: statusMap['Approved'] || 0,
        cancelled: statusMap['Cancelled'] || 0,
        urgent: priorityMap['Urgent'] || 0,
        high: priorityMap['High'] || 0,
        medium: priorityMap['Medium'] || 0,
        low: priorityMap['Low'] || 0,
        // Drow Design status counts
        drow: {
          startWorking: drowMap['START WORKING'] || 0,
          reviewSample: drowMap['REVIEW SAMPLE'] || 0,
          finalSample: drowMap['FINAL SAMPLE'] || 0,
        },
        // Colour Matching status counts
        cm: {
          colourPanton: cmMap['COLOUR PANTON'] || 0,
          reviewSample: cmMap['REVIEW SAMPLE'] || 0,
          finalSample: cmMap['FINAL SAMPLE'] || 0,
        },
        // Final Design status counts
        final: {
          finalSample: finalMap['FINAL SAMPLE'] || 0,
          rejectDrow: finalMap['REJECT SAMPLE drowning'] || 0,
          rejectCM: finalMap['REJECT SAMPLE FOR C.M.'] || 0,
          approvedSample: finalMap['APPROVED SAMPLE'] || 0,
        },
      };
    });

    return res.status(200).json({
      success: true,
      data: statsData,
    });
  } catch (err) {
    logger.error('getDesignerStats error: %o', err);
    return res.status(500).json({ error: err.message || 'Failed to fetch stats' });
  }
};

module.exports = {
  createDesignerTask,
  getNextDesignNumbers,
  getDesignerTasks,
  getDesignerTaskById,
  updateDesignerTask,
  addTaskComment,
  updateTaskStage,
  deleteDesignerTask,
  getDesignerStats,
};
