const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const { ChatRoom, ChatMessage, user: User } = require('../db/models');
const JobPrintLog = require('../db/models/jobPrintLog.model');
const RawMaterialTransaction = require('../db/models/rawMaterialTransaction.model');
const { dispatchChatMessage } = require('../controllers/chatController');
const { generateCombinedExecutiveReport } = require('../controllers/fabric.controller');
const { getRedisClient } = require('../db/redisClient');
const { isR2Configured, uploadToR2 } = require('../utils/r2Storage');
const {
  isManualOrHelpDocument,
  isHelpOrManualCommand,
  handleManualOrHelpCommand,
} = require('./botGroupManuals.service');
const logger = require('../config/logger');

const EDP_PRINTING_GROUP_NAME = 'EDP | Printing Department';
const BOT_NAME = 'EDP Printing Bot';
const SENDER_TAG = 'edp-printing-bot';
const DEFAULT_OWNER_EMAIL = 'harshitsidapara2468@gmail.com';
const DEFAULT_OWNER_ID = '6a3117fd0c36d0a94603e8fe';
const LOCAL_REPORTS_DIR = path.join(__dirname, '../../uploads/edp-reports');

const _inFlightMessageIds = new Set();

function getIstComponents(dateInput = new Date()) {
  const istMs = new Date(dateInput).getTime() + 330 * 60 * 1000;
  const d = new Date(istMs);
  const year = d.getUTCFullYear();
  const month = d.getUTCMonth() + 1;
  const day = d.getUTCDate();
  const dayOfWeek = d.getUTCDay(); // 0=Sun .. 6=Sat
  const hours = d.getUTCHours();
  const minutes = d.getUTCMinutes();
  const mm = String(month).padStart(2, '0');
  const dd = String(day).padStart(2, '0');
  return {
    year,
    month,
    day,
    dayOfWeek,
    hours,
    minutes,
    ymd: `${year}-${mm}-${dd}`,
    displayDate: `${dd}/${mm}/${year}`,
  };
}

function addDaysToYmd(ymd, deltaDays) {
  const [y, m, d] = String(ymd).split('-').map((n) => parseInt(n, 10));
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

function formatDisplayDate(ymd) {
  if (!ymd || !/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return ymd || '';
  const [y, m, d] = ymd.split('-');
  return `${d}/${m}/${y}`;
}

function normalizeDateToken(raw) {
  const s = String(raw || '').trim();
  if (!s) return null;
  let m = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (m) {
    const yy = Number(m[1]);
    const mm = Number(m[2]);
    const dd = Number(m[3]);
    if (mm >= 1 && mm <= 12 && dd >= 1 && dd <= 31) {
      return `${yy}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
    }
  }
  m = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})$/);
  if (m) {
    const dd = Number(m[1]);
    const mm = Number(m[2]);
    let yy = Number(m[3]);
    if (yy < 100) yy += 2000;
    if (mm >= 1 && mm <= 12 && dd >= 1 && dd <= 31) {
      return `${yy}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
    }
  }
  return null;
}

async function resolveOwnerUser() {
  try {
    let owner = await User.findById(DEFAULT_OWNER_ID).select('_id name email').lean();
    if (!owner) {
      owner = await User.findOne({ email: DEFAULT_OWNER_EMAIL }).select('_id name email').lean();
    }
    if (!owner) {
      owner = await User.findOne({ isMainAdmin: true }).select('_id name email').lean();
    }
    return owner || { _id: new mongoose.Types.ObjectId(DEFAULT_OWNER_ID), name: 'Harshit Sidapara (HASI)' };
  } catch (_) {
    return { _id: new mongoose.Types.ObjectId(DEFAULT_OWNER_ID), name: 'Harshit Sidapara (HASI)' };
  }
}

async function ensureEdpPrintingGroup() {
  let room = await ChatRoom.findOne({
    name: EDP_PRINTING_GROUP_NAME,
    type: 'group',
    isArchived: { $ne: true },
  });

  if (!room) {
    const owner = await resolveOwnerUser();
    room = await ChatRoom.create({
      name: EDP_PRINTING_GROUP_NAME,
      type: 'group',
      e2eeEnabled: false,
      members: [owner._id],
      admins: [owner._id],
      createdBy: owner._id,
      lastSeq: 0,
      unreadBy: [],
    });
    logger.info(`[EdpPrintingBot] Created group "${EDP_PRINTING_GROUP_NAME}" (${room._id})`);
  }
  return room;
}

async function uploadExecutiveReportPdf({ buffer, fileName }) {
  const safeName = String(fileName || 'Elite_Digital_Prints_Executive_Summary.pdf').replace(/[^a-zA-Z0-9._-]/g, '_');
  let fileUrl = '';
  if (isR2Configured()) {
    fileUrl = await uploadToR2({
      buffer,
      fileName: `${Date.now()}_${safeName}`,
      mimeType: 'application/pdf',
      folder: 'edp-reports',
      originalName: fileName,
    });
  } else {
    await fs.promises.mkdir(LOCAL_REPORTS_DIR, { recursive: true });
    const uniqueName = `${Date.now()}_${safeName}`;
    await fs.promises.writeFile(path.join(LOCAL_REPORTS_DIR, uniqueName), buffer);
    fileUrl = `/uploads/edp-reports/${uniqueName}`;
  }
  return {
    fileName,
    fileType: 'pdf',
    mimeType: 'application/pdf',
    fileUrl,
    fileSize: buffer.length,
  };
}

async function postToEdpPrintingGroup({
  content,
  replyTo = null,
  mentions = [],
  attachment = null,
  activityMeta = undefined,
  io = null,
}) {
  try {
    const room = await ensureEdpPrintingGroup();
    const owner = await resolveOwnerUser();
    const updatedRoom = await ChatRoom.findByIdAndUpdate(
      room._id,
      { $inc: { lastSeq: 1 }, updatedAt: new Date() },
      { new: true }
    );

    const mentionIds = Array.from(
      new Set((mentions || []).map((id) => String(id)).filter((id) => mongoose.Types.ObjectId.isValid(id)))
    ).map((id) => new mongoose.Types.ObjectId(id));

    const newMessage = await ChatMessage.create({
      roomId: room._id,
      senderId: owner._id,
      senderName: BOT_NAME,
      content: String(content || '').trim(),
      replyTo: replyTo || null,
      mentions: mentionIds,
      attachment: attachment || undefined,
      activityMeta: activityMeta || undefined,
      type: attachment ? 'attachment' : 'text',
      msgType: 'human',
      priority: 'normal',
      readBy: [],
      createdAt: new Date(),
      roomSeq: updatedRoom?.lastSeq || 1,
    });

    const populatedMessage = await ChatMessage.findById(newMessage._id)
      .populate('senderId', 'name username email role')
      .populate('mentions', 'name username email')
      .populate({
        path: 'replyTo',
        populate: { path: 'senderId', select: 'name username email' },
      });

    const activeIo = io || global.io;
    if (activeIo) {
      await dispatchChatMessage({
        io: activeIo,
        roomId: String(room._id),
        populatedMessage,
        targetRoom: updatedRoom || room,
        senderId: SENDER_TAG,
        rawContent: content,
        priority: 'normal',
      }).catch((err) => logger.warn('[EdpPrintingBot] dispatchChatMessage warning:', err.message));
    }

    return newMessage;
  } catch (err) {
    logger.error('[EdpPrintingBot] postToEdpPrintingGroup error:', err);
    return null;
  }
}

const fmtMtr = (v) => `${Number(v || 0).toLocaleString('en-IN', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} m`;
const fmtRs = (v) => `₹${Number(v || 0).toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;

function formatExecutiveSummaryChatMessage({
  title,
  periodLabel,
  shiftBadge,
  summary,
  note = '',
}) {
  const s = summary || {};
  const lines = [
    `🏭 **${title || 'ELITE DIGITAL PRINTS — EXECUTIVE SUMMARY REPORT'}**`,
    `📅 **Period:** ${periodLabel} · 🕒 **Shift:** ${shiftBadge}`,
    '',
    `🖨️ **Machine Production:** **${fmtMtr(s.totalMachinePrintedMtr)}** *(${s.totalMachineJobCardCount || 0} Job Cards · ${s.detailedPrintLogsCount || 0} Logs)*`,
    `   • Grando: **${fmtMtr(s.grandoTotal)}** *(1P: ${fmtMtr(s.grando1Pass)} | 2P: ${fmtMtr(s.grando2Pass)})*`,
    `   • Printdot: **${fmtMtr(s.printdotTotal)}** *(1P: ${fmtMtr(s.printdot1Pass)} | 2P: ${fmtMtr(s.printdot2Pass)})*`,
    `   • MTD Printed: **${fmtMtr(s.mtdMachinePrintedMtr)}** | WTD: **${fmtMtr(s.wtdMachinePrintedMtr)}**`,
    '',
    `🧵 **Fabric Inventory:** Open **${fmtMtr(s.totalFabricOpeningMtr)}** | Inw **+${fmtMtr(s.totalInwardMtr)}** | Used **-${fmtMtr(s.totalOutwardMtr)}** | Closing **${fmtMtr(s.totalFabricClosingMtr)}**`,
    `🚚 **Challan Dispatches:** **${fmtMtr(s.totalChallanMtr)}** *(${s.challanCount || 0} Challans · ${s.totalChallanTp || 0} TP · Dispatch Pending: ${fmtMtr(s.pendingDispatches)})*`,
    `📜 **Consumables:** Paper Used **${fmtMtr(s.grandTotPaperAll)}** (${Number(s.grandTotPaperRolls || 0).toFixed(1)} Rolls) · Ink Consumed **${Number(s.grandTotInkAll || 0).toFixed(2)} Ltr**`,
    '',
    `💰 **Accounts & Liquidity:**`,
    `   • Sales Invoices (${s.periodInvoicesCount || 0}): Billed **${fmtRs(s.totalInvBilled)}** | Collected **${fmtRs(s.totalInvPaid)}** | Due **${fmtRs(s.totalInvDue)}**`,
    `   • Funds Closing: Cash **${fmtRs(s.cashClosing)}** | Bank **${fmtRs(s.bankClosing)}** | Total **${fmtRs(s.totalFundsClosing)}**`,
    '',
    `⚙️ **Efficiency:** **${Number(s.prodEfficiencyPct || 0).toFixed(1)}%** *(Shortage/Wastage: ${fmtMtr(s.prodShortageMtr)} / ${Number(s.prodWastagePct || 0).toFixed(2)}%)*`,
  ];

  if (Array.isArray(s.topDebtors) && s.topDebtors.length > 0) {
    lines.push(
      `📌 **Top Receivables:** ${s.topDebtors.map((d) => `${d.name} (${fmtRs(d.due)})`).join(' · ')}`
    );
  }
  if (note) {
    lines.push('', `ℹ️ ${note}`);
  }
  return lines.join('\n');
}

/**
 * Inspect whether Night Shift production/raw-material logs exist for the night window
 * spanning yesterday evening through this morning before 09:30 AM IST.
 */
async function findNightShiftActivity({ yesterdayYmd, todayYmd }) {
  const overnightStartIso = `${yesterdayYmd}T18:00:00.000+05:30`;
  const overnightEndIso = `${todayYmd}T09:29:59.999+05:30`;
  const onStart = new Date(overnightStartIso);
  const onEnd = new Date(overnightEndIso);

  const printLogs = await JobPrintLog.find({
    $and: [
      { shift: { $regex: /^(?:night|evening)$/i } },
      {
        $or: [
          { created_date_time: { $gte: onStart, $lte: onEnd } },
          { date: { $gte: new Date(`${yesterdayYmd}T00:00:00.000+05:30`), $lte: new Date(`${yesterdayYmd}T23:59:59.999+05:30`) } },
          { date: { $gte: new Date(`${yesterdayYmd}T00:00:00.000Z`), $lte: new Date(`${yesterdayYmd}T23:59:59.999Z`) } },
          { date: yesterdayYmd },
        ],
      },
    ],
  })
    .select('machineName meters operatorName shift date created_date_time')
    .lean();

  const nightRawLogs = await RawMaterialTransaction.find({
    $and: [
      {
        $or: [
          { companyEntity: { $in: ['Elite Digital Print', 'Elite Digital Prints'] } },
          { companyEntity: { $exists: false } },
          { companyEntity: null },
          { companyEntity: '' },
        ],
      },
      {
        $or: [
          { notes: { $regex: /night/i } },
          { shift: { $regex: /night/i } },
        ],
      },
      {
        $or: [
          { createdAt: { $gte: onStart, $lte: onEnd } },
          { date: { $gte: new Date(`${yesterdayYmd}T00:00:00.000+05:30`), $lte: new Date(`${yesterdayYmd}T23:59:59.999+05:30`) } },
          { date: { $gte: new Date(`${yesterdayYmd}T00:00:00.000Z`), $lte: new Date(`${yesterdayYmd}T23:59:59.999Z`) } },
        ],
      },
    ],
  })
    .select('_id materialName qty notes date createdAt')
    .lean();

  const totalMeters = printLogs.reduce((s, l) => s + (Number(l.meters) || 0), 0);
  const operators = Array.from(new Set(printLogs.map((l) => String(l.operatorName || '').trim()).filter(Boolean)));
  const machines = Array.from(new Set(printLogs.map((l) => String(l.machineName || '').trim()).filter(Boolean)));

  return {
    hasNightShift: printLogs.length > 0 || nightRawLogs.length > 0,
    printLogCount: printLogs.length,
    nightRawCount: nightRawLogs.length,
    totalMeters,
    operators,
    machines,
    overnightStartIso,
    overnightEndIso,
  };
}

async function acquireReportPostLock(roomId, reportKey) {
  if (!reportKey) return true;
  try {
    const existing = await ChatMessage.exists({
      roomId,
      senderName: BOT_NAME,
      'activityMeta.recordRef': reportKey,
      isDeleted: { $ne: true },
    });
    if (existing) return false;
  } catch (_) {}

  try {
    const redis = typeof getRedisClient === 'function' ? getRedisClient() : null;
    if (redis && typeof redis.set === 'function') {
      const ok = await redis.set(`edpprinting:auto:${reportKey}`, String(process.pid), 'EX', 600, 'NX');
      return ok === 'OK';
    }
  } catch (_) {}
  return true;
}

async function postExecutiveSummaryReportToGroup({
  dateStart,
  dateEnd,
  shift = 'all',
  shiftFilterMode = '',
  shiftLabel = 'All Shifts',
  startTime = '09:00 AM',
  stopTime = '09:30 PM',
  overnightStartIso = '',
  overnightEndIso = '',
  title = 'ELITE DIGITAL PRINTS — EXECUTIVE SUMMARY REPORT',
  periodLabel = '',
  replyTo = null,
  reportKey = '',
  skipPdf = false,
  note = '',
  io = null,
}) {
  const room = await ensureEdpPrintingGroup();
  if (reportKey) {
    const ok = await acquireReportPostLock(room._id, reportKey);
    if (!ok) {
      logger.info(`[EdpPrintingBot] Skipping duplicate auto-report for key "${reportKey}".`);
      return null;
    }
  }

  const { pdfBuffer, summary } = await generateCombinedExecutiveReport({
    query: {
      dateStart,
      dateEnd,
      shift,
      shiftFilterMode,
      shiftLabel,
      startTime,
      stopTime,
      overnightStartIso,
      overnightEndIso,
    },
    collectPdf: !skipPdf,
  });

  const resolvedPeriodLabel =
    periodLabel ||
    (dateStart === dateEnd
      ? formatDisplayDate(dateStart)
      : `${formatDisplayDate(dateStart)} to ${formatDisplayDate(dateEnd)}`);

  let attachment = null;
  if (!skipPdf && pdfBuffer && pdfBuffer.length > 0) {
    const shiftSlug = shiftLabel.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
    const dateSlug = dateStart === dateEnd ? dateStart : `${dateStart}_to_${dateEnd}`;
    const fileName = `EDP_Executive_Summary_${dateSlug}_${shiftSlug}.pdf`;
    attachment = await uploadExecutiveReportPdf({ buffer: pdfBuffer, fileName });
  }

  const content = formatExecutiveSummaryChatMessage({
    title,
    periodLabel: resolvedPeriodLabel,
    shiftBadge: shiftLabel,
    summary,
    note,
  });

  return postToEdpPrintingGroup({
    content,
    replyTo,
    attachment,
    activityMeta: {
      action: 'EDP_EXEC_SUMMARY_REPORT',
      module: 'Fabric',
      department: 'Elite Digital Prints',
      recordRef: reportKey || `${resolvedPeriodLabel} (${shiftLabel})`,
      recordData: {
        companyEntity: 'Elite Digital Prints',
        dateStart,
        dateEnd,
        shift: shiftLabel,
        printedMtr: Number(summary?.totalMachinePrintedMtr || 0).toFixed(2),
      },
    },
    io,
  });
}

/**
 * Scheduled Mon-Sat at 9:30 PM IST: Morning Shift Executive Summary Report
 */
async function postScheduledMorningShiftReport({ io = null, now = new Date() } = {}) {
  try {
    const ist = getIstComponents(now);
    const todayYmd = ist.ymd;
    const reportKey = `AUTO_MORNING_${todayYmd}`;

    const res = await postExecutiveSummaryReportToGroup({
      dateStart: todayYmd,
      dateEnd: todayYmd,
      shift: 'Morning',
      shiftFilterMode: 'morning_inclusive',
      shiftLabel: 'Morning Shift',
      startTime: '09:00 AM',
      stopTime: '09:30 PM',
      title: 'ELITE DIGITAL PRINTS — EXECUTIVE SUMMARY REPORT (MORNING SHIFT)',
      periodLabel: `${ist.displayDate}`,
      reportKey,
      note: 'Auto-generated Nightly Morning-Shift Report (Mon–Sat 9:30 PM IST).',
      io,
    });
    if (res) {
      logger.info(`[EdpPrintingBot] Posted Morning Shift report for ${todayYmd}.`);
    }
    return res;
  } catch (err) {
    logger.error('[EdpPrintingBot] postScheduledMorningShiftReport error:', err);
    return null;
  }
}

/**
 * Scheduled Daily at 9:30 AM IST:
 * Checks whether Night Shift ran overnight; ONLY sends report if Night Shift activity exists.
 */
async function postScheduledNightShiftReportIfActive({ io = null, now = new Date() } = {}) {
  try {
    const ist = getIstComponents(now);
    const todayYmd = ist.ymd;
    const yesterdayYmd = addDaysToYmd(todayYmd, -1);

    const activity = await findNightShiftActivity({ yesterdayYmd, todayYmd });
    if (!activity.hasNightShift) {
      logger.info(`[EdpPrintingBot] No Night Shift activity detected for ${yesterdayYmd} night; skipping 9:30 AM post.`);
      return null;
    }

    const reportKey = `AUTO_NIGHT_${yesterdayYmd}`;
    const opNote =
      activity.operators.length > 0 ? ` · Operators: ${activity.operators.join(', ')}` : '';
    const res = await postExecutiveSummaryReportToGroup({
      dateStart: yesterdayYmd,
      dateEnd: yesterdayYmd,
      shift: 'Night',
      shiftFilterMode: 'night_overnight',
      shiftLabel: 'Night Shift',
      startTime: '09:30 PM',
      stopTime: '09:30 AM',
      overnightStartIso: activity.overnightStartIso,
      overnightEndIso: activity.overnightEndIso,
      title: 'ELITE DIGITAL PRINTS — EXECUTIVE SUMMARY REPORT (NIGHT SHIFT)',
      periodLabel: `${formatDisplayDate(yesterdayYmd)} Night → ${ist.displayDate} 9:30 AM`,
      reportKey,
      note: `Auto-generated Night-Shift Report (${activity.printLogCount} print logs · ${fmtMtr(activity.totalMeters)}${opNote}).`,
      io,
    });
    if (res) {
      logger.info(`[EdpPrintingBot] Posted Night Shift report for ${yesterdayYmd} night.`);
    }
    return res;
  } catch (err) {
    logger.error('[EdpPrintingBot] postScheduledNightShiftReportIfActive error:', err);
    return null;
  }
}

function parseEdpPrintingCommand(rawText) {
  const text = String(rawText || '').trim();
  if (!text) return null;

  const clean = text.replace(/^\/+/, '').trim();
  const lower = clean.toLowerCase();
  const ist = getIstComponents();
  const todayYmd = ist.ymd;
  const yesterdayYmd = addDaysToYmd(todayYmd, -1);

  if (/^(?:status|schedule|info)$/i.test(lower)) {
    return { type: 'status' };
  }
  if (/^(?:summary|kpi|kpis)$/i.test(lower)) {
    return { type: 'report', dateStart: todayYmd, dateEnd: todayYmd, shiftMode: 'all', skipPdf: true };
  }
  if (/^(?:report|today|executive\s+summary|daily\s+report)$/i.test(lower)) {
    return { type: 'report', dateStart: todayYmd, dateEnd: todayYmd, shiftMode: 'all', skipPdf: false };
  }
  if (/^yesterday(?:\s+report)?$/i.test(lower)) {
    return { type: 'report', dateStart: yesterdayYmd, dateEnd: yesterdayYmd, shiftMode: 'all', skipPdf: false };
  }
  if (/^(?:week|wtd)(?:\s+report)?$/i.test(lower)) {
    const distToMonday = (ist.dayOfWeek + 6) % 7;
    const weekStart = addDaysToYmd(todayYmd, -distToMonday);
    return { type: 'report', dateStart: weekStart, dateEnd: todayYmd, shiftMode: 'all', skipPdf: false };
  }
  if (/^(?:month|mtd)(?:\s+report)?$/i.test(lower)) {
    const monthStart = `${ist.year}-${String(ist.month).padStart(2, '0')}-01`;
    return { type: 'report', dateStart: monthStart, dateEnd: todayYmd, shiftMode: 'all', skipPdf: false };
  }
  if (/^morning(?:\s+shift)?(?:\s+today)?(?:\s+report)?$/i.test(lower)) {
    return { type: 'report', dateStart: todayYmd, dateEnd: todayYmd, shiftMode: 'morning', skipPdf: false };
  }
  if (/^morning(?:\s+shift)?\s+yesterday$/i.test(lower)) {
    return { type: 'report', dateStart: yesterdayYmd, dateEnd: yesterdayYmd, shiftMode: 'morning', skipPdf: false };
  }
  if (/^night(?:\s+shift)?(?:\s+(?:report|today|yesterday|latest))?$/i.test(lower)) {
    return { type: 'night_check', targetYmd: yesterdayYmd, endYmd: todayYmd };
  }

  // Custom date or date range command: "10-12-2026", "01-12-2026 to 10-12-2026", "report 10-12-2026 morning"
  const shiftModifier = /\bnight\b/i.test(lower) ? 'night' : /\bmorning\b/i.test(lower) ? 'morning' : 'all';
  const stripped = clean
    .replace(/\b(?:report|summary|morning|night|shift)\b/gi, ' ')
    .trim();

  const rangeMatch = stripped.match(/^([0-9]{1,4}[-/][0-9]{1,2}[-/][0-9]{1,4})\s+(?:to|-)\s+([0-9]{1,4}[-/][0-9]{1,2}[-/][0-9]{1,4})$/i);
  if (rangeMatch) {
    const ds = normalizeDateToken(rangeMatch[1]);
    const de = normalizeDateToken(rangeMatch[2]);
    if (ds && de) {
      return {
        type: 'report',
        dateStart: ds <= de ? ds : de,
        dateEnd: ds <= de ? de : ds,
        shiftMode: shiftModifier,
        skipPdf: false,
      };
    }
  }

  const singleDate = normalizeDateToken(stripped);
  if (singleDate) {
    return { type: 'report', dateStart: singleDate, dateEnd: singleDate, shiftMode: shiftModifier, skipPdf: false };
  }

  return null;
}

async function processEdpPrintingMessage({ room, message, user, io = null }) {
  try {
    if (!room || !message) return;
    if (String(room.name || '').trim().toLowerCase() !== EDP_PRINTING_GROUP_NAME.toLowerCase()) return;
    if (message.senderName === BOT_NAME) return;

    const msgIdStr = String(message._id || '');
    if (msgIdStr && _inFlightMessageIds.has(msgIdStr)) return;
    if (msgIdStr) _inFlightMessageIds.add(msgIdStr);

    try {
      const attachment = message.attachment || null;
      const text = String(message.content || '').trim();
      if (isManualOrHelpDocument({ attachment, content: text })) return;

      if (!attachment && isHelpOrManualCommand(text)) {
        await handleManualOrHelpCommand({ room, message, io });
        return;
      }

      const cmd = parseEdpPrintingCommand(text);
      if (!cmd) return;

      if (cmd.type === 'status') {
        await postToEdpPrintingGroup({
          content: [
            `🏭 **EDP Printing Bot — Schedule & Commands**`,
            `• 🌙 **Mon–Sat at 9:30 PM IST:** Auto-posts **Morning Shift** Executive Summary + PDF.`,
            `• ☀️ **9:30 AM IST (Next Morning):** Checks overnight logs & auto-posts **Night Shift** Report + PDF *only if a Night Shift ran*.`,
            '',
            `💬 **On-Demand Commands:**`,
            `• \`report\` / \`today\` · \`morning\` · \`night\` · \`yesterday\` · \`week\` · \`month\``,
            `• \`summary\` *(fast KPIs without PDF)* · \`10-12-2026\` or \`01-12-2026 to 10-12-2026\``,
          ].join('\n'),
          replyTo: message._id,
          io,
        });
        return;
      }

      if (cmd.type === 'night_check') {
        const activity = await findNightShiftActivity({
          yesterdayYmd: cmd.targetYmd,
          todayYmd: cmd.endYmd,
        });
        if (!activity.hasNightShift) {
          await postToEdpPrintingGroup({
            content: `ℹ️ No **Night Shift** logs were recorded for **${formatDisplayDate(cmd.targetYmd)} Night → ${formatDisplayDate(cmd.endYmd)} 9:30 AM**.`,
            replyTo: message._id,
            io,
          });
          return;
        }
        await postExecutiveSummaryReportToGroup({
          dateStart: cmd.targetYmd,
          dateEnd: cmd.targetYmd,
          shift: 'Night',
          shiftFilterMode: 'night_overnight',
          shiftLabel: 'Night Shift',
          startTime: '09:30 PM',
          stopTime: '09:30 AM',
          overnightStartIso: activity.overnightStartIso,
          overnightEndIso: activity.overnightEndIso,
          title: 'ELITE DIGITAL PRINTS — EXECUTIVE SUMMARY REPORT (NIGHT SHIFT)',
          periodLabel: `${formatDisplayDate(cmd.targetYmd)} Night → ${formatDisplayDate(cmd.endYmd)} 9:30 AM`,
          replyTo: message._id,
          note: `Requested by ${user?.name || user?.username || 'Member'} · ${activity.printLogCount} print logs (${fmtMtr(activity.totalMeters)}).`,
          io,
        });
        return;
      }

      if (cmd.type === 'report') {
        const shiftCfg =
          cmd.shiftMode === 'morning'
            ? { shift: 'Morning', shiftFilterMode: 'morning_inclusive', shiftLabel: 'Morning Shift', startTime: '09:00 AM', stopTime: '09:30 PM' }
            : cmd.shiftMode === 'night'
              ? { shift: 'Night', shiftFilterMode: '', shiftLabel: 'Night Shift', startTime: '09:30 PM', stopTime: '09:30 AM' }
              : { shift: 'all', shiftFilterMode: '', shiftLabel: 'All Shifts', startTime: '09:00 AM', stopTime: '09:30 PM' };

        await postExecutiveSummaryReportToGroup({
          dateStart: cmd.dateStart,
          dateEnd: cmd.dateEnd,
          ...shiftCfg,
          replyTo: message._id,
          skipPdf: Boolean(cmd.skipPdf),
          note: `Requested by ${user?.name || user?.username || 'Member'}`,
          io,
        });
      }
    } finally {
      if (msgIdStr) {
        setTimeout(() => _inFlightMessageIds.delete(msgIdStr), 30000);
      }
    }
  } catch (err) {
    logger.error('[EdpPrintingBot] processEdpPrintingMessage error:', err);
  }
}

module.exports = {
  EDP_PRINTING_GROUP_NAME,
  BOT_NAME,
  getIstComponents,
  addDaysToYmd,
  normalizeDateToken,
  parseEdpPrintingCommand,
  formatExecutiveSummaryChatMessage,
  ensureEdpPrintingGroup,
  findNightShiftActivity,
  postScheduledMorningShiftReport,
  postScheduledNightShiftReportIfActive,
  postExecutiveSummaryReportToGroup,
  processEdpPrintingMessage,
};
