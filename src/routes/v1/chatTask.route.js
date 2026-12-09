const express = require('express');
const { S3Client, PutObjectCommand } = require('@aws-sdk/client-s3');
const { getSignedUrl } = require('@aws-sdk/s3-request-presigner');
const crypto = require('crypto');
const config = require('../../config/config');
const { ChatRoom, ChatMessage, Task, BillingInvoice, FabricChallan, JobCard, StitchingChallan, user: User } = require('../../db/models');
const multer = require('multer');
const path = require('path');
const fs = require('fs');

const { isR2Configured, uploadToR2, getPresignedR2UploadUrl } = require('../../utils/r2Storage');
const { decodeUnicodeFileName, sanitizeUnicodeKeyName } = require('../../utils/unicodeFileHelper');
const { syncCommunicationGroups } = require('../../utils/syncCommunicationGroups');
const communicationController = require('../../controllers/communication.controller');
const { requireAdmin, requireGroupAccess } = require('../../middlewares/auth.middleware');

// Ensure uploads dir exists
const uploadsDir = path.join(__dirname, '../../../uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

const memoryStorage = multer.memoryStorage();
const diskStorage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, uploadsDir);
  },
  filename: function (req, file, cb) {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    cb(null, 'chat-' + uniqueSuffix + path.extname(file.originalname));
  }
});

const FORBIDDEN_EXTENSIONS = [
  '.exe', '.bat', '.cmd', '.sh', '.bash', '.php', '.phtml',
  '.cgi', '.pl', '.py', '.vbs', '.msi', '.jar', '.scr', '.html', '.htm',
  '.svg', '.xhtml', '.bin', '.dll', '.so', '.com'
];

const ALLOWED_EXTENSIONS = [
  // Images (SVG intentionally excluded to prevent stored XSS payloads)
  '.jpg', '.jpeg', '.png', '.webp', '.gif', '.bmp', '.ico', '.avif',
  // Documents
  '.pdf', '.doc', '.docx', '.txt', '.rtf', '.odt',
  // Spreadsheets
  '.csv', '.xlsx', '.xls', '.tsv', '.json',
  // Audio
  '.mp3', '.wav', '.ogg', '.m4a', '.aac', '.webm',
  // Video
  '.mp4', '.mov', '.avi', '.mkv',
  // Archives
  '.zip', '.rar', '.7z', '.tar', '.gz'
];

function verifyFileSignature(buffer, ext) {
  if (!buffer || buffer.length < 4) return false;
  const cleanExt = (ext || '').toLowerCase();

  // PNG: 89 50 4E 47
  if (cleanExt === '.png') {
    return buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4E && buffer[3] === 0x47;
  }
  // JPEG / JFIF: FF D8 FF
  if (cleanExt === '.jpg' || cleanExt === '.jpeg' || cleanExt === '.jfif') {
    return buffer[0] === 0xFF && buffer[1] === 0xD8 && buffer[2] === 0xFF;
  }
  // GIF: 47 49 46 38
  if (cleanExt === '.gif') {
    return buffer[0] === 0x47 && buffer[1] === 0x49 && buffer[2] === 0x46 && buffer[3] === 0x38;
  }
  // PDF: 25 50 44 46 (%PDF)
  if (cleanExt === '.pdf') {
    return buffer[0] === 0x25 && buffer[1] === 0x50 && buffer[2] === 0x44 && buffer[3] === 0x46;
  }
  // WEBP: 52 49 46 46 (RIFF) ... 57 45 42 50 (WEBP)
  if (cleanExt === '.webp') {
    return buffer.length >= 12 &&
      buffer.toString('ascii', 0, 4) === 'RIFF' &&
      buffer.toString('ascii', 8, 12) === 'WEBP';
  }
  // BMP: 42 4D
  if (cleanExt === '.bmp') {
    return buffer[0] === 0x42 && buffer[1] === 0x4D;
  }
  // ZIP / XLSX / DOCX: 50 4B 03 04 (PK)
  if (cleanExt === '.zip' || cleanExt === '.xlsx' || cleanExt === '.docx' || cleanExt === '.pptx' || cleanExt === '.jar') {
    return buffer[0] === 0x50 && buffer[1] === 0x4B && (buffer[2] === 0x03 || buffer[2] === 0x05 || buffer[2] === 0x07);
  }
  // Legacy MS Office (DOC/XLS): D0 CF 11 E0
  if (cleanExt === '.doc' || cleanExt === '.xls') {
    return (buffer[0] === 0xD0 && buffer[1] === 0xCF && buffer[2] === 0x11 && buffer[3] === 0xE0) ||
           (buffer[0] === 0x50 && buffer[1] === 0x4B);
  }
  // Text formats: CSV / plain text / SVG / Markdown / JSON (no null bytes in initial chunk)
  if (cleanExt === '.csv' || cleanExt === '.txt' || cleanExt === '.svg' || cleanExt === '.md' || cleanExt === '.json' || cleanExt === '.tsv') {
    return !buffer.slice(0, 512).includes(0x00);
  }
  return true;
}

const upload = multer({
  storage: isR2Configured() ? memoryStorage : diskStorage,
  limits: { fileSize: 10 * 1024 * 1024 }, // 10MB limit per attachment
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (!ext || FORBIDDEN_EXTENSIONS.includes(ext) || !ALLOWED_EXTENSIONS.includes(ext)) {
      const err = new Error(`Unsupported file format (${ext || 'binary'}). Allowed formats: images, documents, spreadsheets, audio, archives.`);
      err.statusCode = 415;
      return cb(err);
    }
    cb(null, true);
  }
});

const router = express.Router();


// Upload Route for Chat & Workspace (Cloudflare R2 Storage)
router.post('/upload', (req, res, next) => {
  upload.any()(req, res, (err) => {
    if (err) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(413).json({ success: false, message: 'File size exceeds maximum allowable limit of 10MB' });
      }
      if (err.statusCode === 415 || err.message?.includes('Unsupported file format') || err.message?.includes('blocked')) {
        return res.status(415).json({ success: false, message: err.message });
      }
      return res.status(400).json({ success: false, message: err.message || 'File upload validation failed' });
    }
    req.file = req.file || (req.files && req.files[0]);
    next();
  });
}, async (req, res) => {
  try {
    req.file = req.file || (req.files && req.files[0]);
    if (!req.file) {
      return res.status(400).json({ success: false, message: 'No file uploaded' });
    }

    if (req.file.size > 10 * 1024 * 1024) {
      return res.status(413).json({ success: false, message: 'File size exceeds maximum allowable limit of 10MB' });
    }

    // Full multi-language / Unicode support (Gujarati, Hindi, Arabic, Chinese, Emoji, Mac UTF-8)
    let cleanOriginalName = decodeUnicodeFileName(req.file.originalname);
    if (!cleanOriginalName || cleanOriginalName.toLowerCase() === 'blob' || cleanOriginalName.toLowerCase() === 'blob.blob' || cleanOriginalName.toLowerCase().startsWith('blob.')) {
      const fallbackExt = path.extname(req.file.originalname) || (req.file.mimetype ? '.' + (req.file.mimetype.split('/')[1] || 'png') : '.png');
      cleanOriginalName = `image-${Date.now()}${fallbackExt}`;
    }
    req.file.originalname = cleanOriginalName;

    const fileExt = path.extname(cleanOriginalName || '').toLowerCase();
    const fileMime = (req.file.mimetype || '').toLowerCase();

    if (!fileExt || FORBIDDEN_EXTENSIONS.includes(fileExt) || !ALLOWED_EXTENSIONS.includes(fileExt)) {
      return res.status(415).json({
        success: false,
        message: `Unsupported file format (${fileExt || fileMime || 'unknown'}). Allowed formats: images, documents, spreadsheets, audio, archives.`
      });
    }

    if (fileExt === '.tif' || fileExt === '.tiff' || fileMime === 'image/tiff' || fileMime === 'image/tif') {
      return res.status(415).json({
        success: false,
        message: 'TIFF files (.tif, .tiff) are not allowed. Please upload JPG, PNG, WEBP, or standard image formats.'
      });
    }

    const fileBuffer = req.file.buffer || (req.file.path && fs.existsSync(req.file.path) ? fs.readFileSync(req.file.path) : null);
    if (!fileBuffer) {
      return res.status(400).json({ success: false, message: 'Unable to read upload payload data' });
    }

    // Verify magic bytes signature matches extension
    if (!verifyFileSignature(fileBuffer, fileExt)) {
      if (req.file.path && fs.existsSync(req.file.path)) {
        try { fs.unlinkSync(req.file.path); } catch (e) {}
      }
      return res.status(415).json({
        success: false,
        message: `File content does not match the claimed extension (${fileExt}). Renamed or spoofed files are rejected.`
      });
    }

    const targetFolder = (req.body?.folder || req.query?.folder || 'Chat').trim();

    // If R2 is configured and file was stored in memory/disk, upload to R2
    if (isR2Configured()) {
      const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
      const ext = path.extname(cleanOriginalName) || '.bin';
      const rawBase = sanitizeUnicodeKeyName(path.basename(cleanOriginalName, ext));
      const fileName = `${rawBase || 'file'}-${uniqueSuffix}${ext}`;
      
      const r2Url = await uploadToR2({
        buffer: fileBuffer,
        fileName,
        originalName: cleanOriginalName,
        mimeType: req.file.mimetype,
        folder: targetFolder
      });

      // Cleanup local temp file if it was saved on disk
      if (req.file.path && fs.existsSync(req.file.path)) {
        try { fs.unlinkSync(req.file.path); } catch (e) {}
      }

      return res.json({
        success: true,
        fileUrl: r2Url,
        url: r2Url,
        fileName: cleanOriginalName,
        originalName: cleanOriginalName,
        fileSize: req.file.size,
        fileType: req.file.mimetype,
        folder: targetFolder
      });
    }

    // Fallback local file URL
    const host = req.get('host');
    const protocol = req.protocol;
    const fileUrl = `${protocol}://${host}/uploads/${encodeURI(req.file.filename)}`;
    return res.json({ 
      success: true, 
      fileUrl,
      url: fileUrl,
      fileName: cleanOriginalName,
      originalName: cleanOriginalName,
      fileSize: req.file.size,
      fileType: req.file.mimetype,
      folder: targetFolder
    });
  } catch (error) {
    console.error('Error handling upload:', error);
    res.status(500).json({ success: false, message: 'Failed to upload file: ' + error.message });
  }
});

// List R2 Chat & Workspace Attachments
router.get('/r2-attachments', requireAdmin, async (req, res) => {
  try {
    const { listR2Objects } = require('../../utils/r2Storage');
    const items = await listR2Objects({ folder: 'Chat' });

    const roomGroups = {};
    items.forEach(item => {
      const parts = item.key.split('/');
      const roomName = parts.length > 2 ? parts[1] : 'General';
      if (!roomGroups[roomName]) {
        roomGroups[roomName] = { roomName, fileCount: 0, totalSizeBytes: 0, files: [] };
      }
      roomGroups[roomName].fileCount += 1;
      roomGroups[roomName].totalSizeBytes += (item.sizeBytes || 0);
      roomGroups[roomName].files.push(item);
    });

    res.json({
      success: true,
      totalFiles: items.length,
      rooms: Object.values(roomGroups),
      rawFiles: items
    });
  } catch (err) {
    console.error('Error listing chat R2 attachments:', err);
    res.status(500).json({ success: false, message: 'Failed to list R2 chat attachments', error: err.message });
  }
});

// Clear R2 Chat Attachments by Room/Folder
router.delete('/r2-attachments', requireAdmin, async (req, res) => {
  try {
    const { roomName = 'General' } = req.query;
    const { deleteR2Folder } = require('../../utils/r2Storage');

    const cleanRoom = String(roomName).trim().replace(/[^a-zA-Z0-9_-]/g, '_').replace(/_+/g, '_');
    const targetFolder = `Chat/${cleanRoom}`;

    const deletedCount = await deleteR2Folder(targetFolder);

    res.json({
      success: true,
      message: `Successfully cleared ${deletedCount} chat file(s) from Cloudflare R2 under folder "${targetFolder}".`,
      roomName: cleanRoom,
      folder: targetFolder,
      deletedCount
    });
  } catch (err) {
    console.error('Error clearing chat R2 attachments:', err);
    res.status(500).json({ success: false, message: 'Failed to clear R2 chat attachments', error: err.message });
  }
});

// Purge Orphan Chat Files (files in R2 Chat/ with no live message)
router.delete('/r2-orphans', requireAdmin, communicationController.purgeOrphanChatFiles);


router.get('/rooms', communicationController.getGroups);

// Broadcast Today's Operational Data across Auto Screen Groups
router.post('/broadcast-today-data', requireAdmin, async (req, res) => {
  try {
    await syncCommunicationGroups();
    
    const now = new Date();
    const startOfDay = new Date(now.setHours(0, 0, 0, 0));
    const endOfDay = new Date(now.setHours(23, 59, 59, 999));
    const dateFormatted = new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });

    // 1. Fetch Today's Invoices
    const todayInvoices = await BillingInvoice.find({ createdAt: { $gte: startOfDay, $lte: endOfDay } });
    const allInvoices = await BillingInvoice.find({});
    const invCount = todayInvoices.length > 0 ? todayInvoices.length : allInvoices.length;
    const targetInvoices = todayInvoices.length > 0 ? todayInvoices : allInvoices.slice(-5);
    const totalInvAmount = targetInvoices.reduce((sum, i) => sum + (parseFloat(i.grandTotal) || 0), 0);
    const totalPaidAmount = targetInvoices.reduce((sum, i) => sum + (parseFloat(i.amountPaid) || 0), 0);
    const pendingBalance = totalInvAmount - totalPaidAmount;

    // 2. Fetch Today's Delivery Challans
    const todayChallans = await FabricChallan.find({ createdAt: { $gte: startOfDay, $lte: endOfDay } });
    const allChallans = await FabricChallan.find({});
    const challanCount = todayChallans.length > 0 ? todayChallans.length : allChallans.length;
    const targetChallans = todayChallans.length > 0 ? todayChallans : allChallans.slice(-5);
    const totalDispatchedMtr = targetChallans.reduce((sum, c) => sum + (parseFloat(c.totalMtr) || 0), 0);

    // 3. Fetch Today's Job Cards
    const todayJobCards = await JobCard.find({ createdAt: { $gte: startOfDay, $lte: endOfDay } });
    const allJobCards = await JobCard.find({});
    const jcCount = todayJobCards.length > 0 ? todayJobCards.length : allJobCards.length;
    const targetJobCards = todayJobCards.length > 0 ? todayJobCards : allJobCards.slice(-5);
    const totalJcMtr = targetJobCards.reduce((sum, j) => sum + (parseFloat(j.totalMtr) || 0), 0);

    // 4. Fetch Today's Stitching Challans
    const todayStitching = await StitchingChallan.find({ createdAt: { $gte: startOfDay, $lte: endOfDay } });
    const allStitching = await StitchingChallan.find({});
    const stCount = todayStitching.length > 0 ? todayStitching.length : allStitching.length;
    const targetStitching = todayStitching.length > 0 ? todayStitching : allStitching.slice(-5);
    const totalStMtr = targetStitching.reduce((sum, s) => sum + (parseFloat(s.totalMtr || s.meters) || 0), 0);

    // Find system rooms
    const billingRoom = await ChatRoom.findOne({ name: '[EDP] Billing & Invoicing' });
    const fabricRoom = await ChatRoom.findOne({ name: '[EDP] Fabric Inventory' });
    const jobCardRoom = await ChatRoom.findOne({ name: '[EDP] Job Cards' });
    const designRoom = await ChatRoom.findOne({ name: '[EDP] Design Room' });
    const stitchingRoom = await ChatRoom.findOne({ name: '[ST] Stitching Department' });
    const eeRoom = await ChatRoom.findOne({ name: '[EE] E-Commerce Inventory' });

    const adminUser = await User.findOne({ role: 'admin' }) || await User.findOne({}) || { _id: new (require('mongoose').Types.ObjectId)() };

    // Post to Billing Group
    if (billingRoom) {
      const msgText = `📊 **Daily Operations Summary — ${dateFormatted}**\n\n` +
        `🧾 **Total Invoices Issued**: ${invCount} Records\n` +
        `💰 **Total Invoice Value**: ₹ ${totalInvAmount.toLocaleString('en-IN')}\n` +
        `✅ **Total Payments Received**: ₹ ${totalPaidAmount.toLocaleString('en-IN')}\n` +
        `⏳ **Outstanding Balance**: ₹ ${pendingBalance.toLocaleString('en-IN')}\n\n` +
        `*System Report automatically broadcasted to [EDP] Billing & Invoicing Group.*`;
      
      await ChatMessage.create({ roomId: billingRoom._id, senderId: adminUser._id, content: msgText, type: 'text' });
    }

    // Post to Fabric Group
    if (fabricRoom) {
      const msgText = `📦 **Fabric Inventory & Dispatch Summary — ${dateFormatted}**\n\n` +
        `🚚 **Delivery Challans Created**: ${challanCount} Challans\n` +
        `📏 **Total Dispatched Fabric**: ${totalDispatchedMtr.toFixed(2)} meters\n` +
        ` Invoiced Challans: ${targetChallans.filter(c => c.status === 'INVOICED').length} | Pending Billed: ${targetChallans.filter(c => c.status !== 'INVOICED').length}\n\n` +
        `*System Report automatically broadcasted to [EDP] Fabric Inventory Group.*`;

      await ChatMessage.create({ roomId: fabricRoom._id, senderId: adminUser._id, content: msgText, type: 'text' });
    }

    // Post to Job Cards Group
    if (jobCardRoom) {
      const msgText = `📋 **Digital Printing Production Summary — ${dateFormatted}**\n\n` +
        `🖨️ **Active Production Job Cards**: ${jcCount} Job Cards\n` +
        ` Total Printing Meterage: ${totalJcMtr.toFixed(2)} meters\n\n` +
        `*System Report automatically broadcasted to [EDP] Job Cards Group.*`;

      await ChatMessage.create({ roomId: jobCardRoom._id, senderId: adminUser._id, content: msgText, type: 'text' });
    }

    // Post to Stitching Group
    if (stitchingRoom) {
      const msgText = `✂️ **Stitching Department Summary — ${dateFormatted}**\n\n` +
        `🧵 **Stitching Challans Processed**: ${stCount} Records\n` +
        `📏 **Total Fabric Received**: ${totalStMtr.toFixed(2)} meters\n\n` +
        `*System Report automatically broadcasted to [ST] Stitching Department Group.*`;

      await ChatMessage.create({ roomId: stitchingRoom._id, senderId: adminUser._id, content: msgText, type: 'text' });
    }

    // Post to Design Room Group
    if (designRoom) {
      const msgText = `🎨 **Design Room & Master Library Summary — ${dateFormatted}**\n\n` +
        `✨ Master assets, printing patterns and artwork designs synchronized and active.\n\n` +
        `*System Report automatically broadcasted to [EDP] Design Room Group.*`;

      await ChatMessage.create({ roomId: designRoom._id, senderId: adminUser._id, content: msgText, type: 'text' });
    }

    // Post to E-Commerce Group
    if (eeRoom) {
      const msgText = `🏬 **Elite Edition E-Commerce & Retail Summary — ${dateFormatted}**\n\n` +
        `🛍️ Online product catalog, sales dispatches & inventory control active.\n\n` +
        `*System Report automatically broadcasted to [EE] E-Commerce Inventory Group.*`;

      await ChatMessage.create({ roomId: eeRoom._id, senderId: adminUser._id, content: msgText, type: 'text' });
    }

    res.json({ success: true, message: "Today's operations summary successfully broadcasted to all auto screen groups!" });
  } catch (error) {
    console.error('Failed to broadcast today data:', error);
    res.status(500).json({ success: false, message: 'Server Error during broadcast', error: error.message });
  }
});

// Create a Chat Room
router.post('/rooms', async (req, res) => {
  try {
    const { name, type, members } = req.body;
    const room = await ChatRoom.create({ name, type, members });
    const populatedRoom = await ChatRoom.findById(room._id).populate('members', 'name email');
    
    // Broadcast room-created notification to all members' personal channels
    const io = req.app.get('socketio');
    if (io && populatedRoom.members) {
      populatedRoom.members.forEach(member => {
        const memId = member._id || member;
        io.to(`user_${memId}`).emit('room-created', populatedRoom);
      });
    }

    res.json({ success: true, data: populatedRoom });
  } catch (error) {
    console.error(error);
    res.status(500).json({ success: false, message: 'Server Error' });
  }
});

// Get chat history for a room (with cursor-based pagination)
router.get('/rooms/:roomId/messages', requireGroupAccess, async (req, res) => {
  try {
    const { limit = 50, before } = req.query;
    const query = { roomId: req.params.roomId };
    
    if (before) {
      query._id = { $lt: before };
    }

    const limitVal = Math.min(Math.max(parseInt(limit, 10) || 50, 1), 100);

    const messages = await ChatMessage.find(query)
      .populate('senderId', 'name username email')
      .populate('readBy', 'name username email')
      .populate({
        path: 'reactions.user',
        select: 'name username email'
      })
      .populate({
        path: 'replyTo',
        populate: { path: 'senderId', select: 'name username email' }
      })
      .populate({
        path: 'taskId',
        populate: [
          { path: 'assignees', select: 'name email' },
          { path: 'comments.sender', select: 'name username email' }
        ]
      })
      .sort({ createdAt: -1 })
      .limit(limitVal);

    // Reverse to return chronological order (oldest first)
    messages.reverse();

    res.json({ success: true, data: messages });
  } catch (error) {
    console.error(error);
    res.status(500).json({ success: false, message: 'Server Error' });
  }
});

// Send a message to a room via HTTP (e.g. for sharing reports)
router.post('/rooms/:roomId/messages', requireGroupAccess, async (req, res, next) => {
  req.params.groupId = req.params.roomId;
  return communicationController.postGroupMessage(req, res, next);
});

// Get all Tasks (RBAC protected)
router.get('/tasks', async (req, res) => {
  try {
    const userRole = (req.user?.role || '').toLowerCase();
    const isMasterAdmin =
      userRole === 'admin' ||
      userRole === 'super_admin' ||
      Boolean(req.user?.isMainAdmin) ||
      Boolean(req.user?.isAdmin);
    const currentUserId = req.user?._id || req.user?.id;
    const filter = (!isMasterAdmin && currentUserId)
      ? { $or: [{ assignees: currentUserId }, { createdBy: currentUserId }] }
      : {};

    const tasks = await Task.find(filter)
      .populate('assignees', 'name email')
      .populate('createdBy', 'name email')
      .sort({ createdAt: -1 });
    res.json({ success: true, data: tasks });
  } catch (error) {
    console.error(error);
    res.status(500).json({ success: false, message: 'Server Error' });
  }
});

const ExcelJS = require('exceljs');

// Export Tasks to Excel (RBAC protected & fixed populate paths)
router.get('/tasks/export', async (req, res) => {
  try {
    const userRole = (req.user?.role || '').toLowerCase();
    const isMasterAdmin =
      userRole === 'admin' ||
      userRole === 'super_admin' ||
      Boolean(req.user?.isMainAdmin) ||
      Boolean(req.user?.isAdmin);
    const currentUserId = req.user?._id || req.user?.id;
    const filter = (!isMasterAdmin && currentUserId)
      ? { $or: [{ assignees: currentUserId }, { createdBy: currentUserId }] }
      : {};

    const tasks = await Task.find(filter)
      .populate('assignees', 'name email')
      .populate('createdBy', 'name email')
      .populate('comments.sender', 'name username email')
      .populate('timeLogs.user', 'name username email')
      .populate('checklist.assignedTo', 'name email');

    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet('Tasks Overview');

    worksheet.columns = [
      { header: 'ID', key: 'id', width: 25 },
      { header: 'Title', key: 'title', width: 30 },
      { header: 'Description', key: 'description', width: 40 },
      { header: 'Status', key: 'status', width: 15 },
      { header: 'Priority', key: 'priority', width: 15 },
      { header: 'Due Date', key: 'dueDate', width: 20 },
      { header: 'Assignees', key: 'assignees', width: 30 },
      { header: 'Tags', key: 'tags', width: 25 },
      { header: 'Sub-Tasks Status', key: 'subtasks', width: 30 },
      { header: 'Total Logged Hours', key: 'hours', width: 20 },
      { header: 'Created At', key: 'createdAt', width: 25 }
    ];

    tasks.forEach(task => {
      const assigneeNames = (task.assignees || []).map(a => a?.name || a?.email || String(a)).join(', ');
      const tagText = (task.tags || []).map(t => typeof t === 'string' ? t : t.text).filter(Boolean).join(', ');
      
      const checklistItems = task.checklist || [];
      const totalSub = checklistItems.length;
      const completedSub = checklistItems.filter(s => s.completed).length;
      const subtaskStr = totalSub > 0 ? `${completedSub}/${totalSub} completed` : 'N/A';
      
      const totalHours = (task.timeLogs || []).reduce((acc, curr) => {
        const hrs = typeof curr.hours === 'number' ? curr.hours : ((curr.minutes || 0) / 60);
        return acc + hrs;
      }, 0);

      worksheet.addRow({
        id: task._id.toString(),
        title: task.title,
        description: task.description || '',
        status: task.status,
        priority: task.priority,
        dueDate: task.dueDate ? new Date(task.dueDate).toLocaleDateString() : 'N/A',
        assignees: assigneeNames || 'Unassigned',
        tags: tagText || 'None',
        subtasks: subtaskStr,
        hours: totalHours.toFixed(2),
        createdAt: new Date(task.createdAt).toLocaleString()
      });
    });

    worksheet.getRow(1).font = { bold: true };
    
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader(
      'Content-Disposition',
      'attachment; filename=' + 'tasks-export-' + Date.now() + '.xlsx'
    );

    await workbook.xlsx.write(res);
    res.end();
  } catch (error) {
    console.error('Failed to export tasks:', error);
    res.status(500).json({ success: false, message: 'Server Error during Export' });
  }
});

module.exports = router;
