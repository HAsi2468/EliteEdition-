const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const { ChatRoom, ChatMessage, user: User } = require('../db/models');
const JobPrintLog = require('../db/models/jobPrintLog.model');
const JobCard = require('../db/models/jobCard.model');
const PrintMachineState = require('../db/models/printMachineState.model');
const PrintShiftChecklist = require('../db/models/printShiftChecklist.model');
const RawMaterialTransaction = require('../db/models/rawMaterialTransaction.model');
const { buildShiftChecklistChatSummary } = require('../utils/printShiftChecklistSummary');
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

const DEFAULT_PAPER_REORDER_ROLLS = 2;
const DEFAULT_INK_REORDER_LTR = 5;
const _inFlightMessageIds = new Set();
const _roomLanguageCache = new Map();

function normalizeLangCode(raw) {
  const s = String(raw || '').trim().toLowerCase();
  if (!s) return null;
  if (s === 'hi' || s.includes('hindi') || s.includes('हिंदी') || s.includes('हिन्दी') || s === 'hinglish') return 'hi';
  if (s === 'gu' || s.includes('gujarat') || s.includes('guj') || s.includes('ગુજરાતી')) return 'gu';
  if (s === 'en' || s.includes('english')) return 'en';
  return null;
}

const BOT_LOCALES = {
  en: {
    reportTitle: 'ELITE DIGITAL PRINTS — PRINTING MODULE REPORT',
    morningReportTitle: 'ELITE DIGITAL PRINTS — MORNING SHIFT PRINTING REPORT',
    nightReportTitle: 'ELITE DIGITAL PRINTS — NIGHT SHIFT PRINTING REPORT',
    period: 'Period',
    shift: 'Shift',
    morningShift: 'Morning Shift',
    nightShift: 'Night Shift',
    allShifts: 'All Shifts',
    machineProduction: 'Machine Production',
    jobCards: 'Job Cards',
    logs: 'Logs',
    wtdPrinted: 'WTD Printed',
    mtdPrinted: 'MTD Printed',
    operators: 'Operators',
    printConsumables: 'Print Consumables',
    paperUsed: 'Paper Used',
    rolls: 'Rolls',
    ink: 'Ink',
    lowStockTitle: 'Low Stock Alert (Reorder Needed)',
    paperStockTitle: 'PLOTTER PAPER LIVE STOCK',
    inkStockTitle: 'PRINTING INK STOCK & CONSUMPTION',
    combinedStockTitle: 'PRINT CONSUMABLES — LIVE STOCK & LOW ALERTS',
    noStockData: 'No Paper or Ink transactions recorded yet.',
    inStock: 'Closing Stock',
    usedPeriod: 'Used (Today)',
    allStockHealthy: 'All tracked Paper & Ink levels look healthy.',
    scorecardTitle: 'OPERATOR & MACHINE SCORECARD',
    machineUtilization: 'Machine Breakdown',
    operatorRanking: 'Operator Leaderboard',
    noScorecardData: 'No printing logs recorded for',
    langSwitched: 'Bot language set to **English**. All future commands & scheduled reports in this group will use **English**.',
    langTip: 'Switch anytime: `hindi` · `gujarati` · `english`',
    noNightLogs: 'No **Night Shift** logs were recorded for',
    scheduleTitle: 'EDP Printing Bot — Schedule & Commands',
  },
  hi: {
    reportTitle: 'एलीट डिजिटल प्रिंट्स — प्रिंटिंग मॉड्यूल रिपोर्ट',
    morningReportTitle: 'एलीट डिजिटल प्रिंट्स — मॉर्निंग शिफ्ट प्रिंटिंग रिपोर्ट',
    nightReportTitle: 'एलीट डिजिटल प्रिंट्स — नाइट शिफ्ट प्रिंटिंग रिपोर्ट',
    period: 'अवधि',
    shift: 'शिफ्ट',
    morningShift: 'मॉर्निंग शिफ्ट',
    nightShift: 'नाइट शिफ्ट',
    allShifts: 'सभी शिफ्ट',
    machineProduction: 'मशीन प्रोडक्शन',
    jobCards: 'जॉब कार्ड',
    logs: 'लॉग्स',
    wtdPrinted: 'सप्ताह (WTD)',
    mtdPrinted: 'महीना (MTD)',
    operators: 'ऑपरेटर्स',
    printConsumables: 'प्रिंट मटेरियल खर्च',
    paperUsed: 'पेपर खर्च',
    rolls: 'रोल्स',
    ink: 'इंक',
    lowStockTitle: 'कम स्टॉक अलर्ट (रीऑर्डर ज़रूरी)',
    paperStockTitle: 'प्लॉटर पेपर लाइव स्टॉक',
    inkStockTitle: 'प्रिंटिंग इंक स्टॉक और खपत',
    combinedStockTitle: 'प्रिंट मटेरियल — लाइव स्टॉक और अलर्ट',
    noStockData: 'अभी तक पेपर या इंक की कोई एंट्री नहीं मिली है।',
    inStock: 'मौजूदा स्टॉक',
    usedPeriod: 'आज की खपत',
    allStockHealthy: 'सभी ट्रैक किए गए पेपर और इंक का स्टॉक पर्याप्त है।',
    scorecardTitle: 'ऑपरेटर और मशीन स्कोरकार्ड',
    machineUtilization: 'मशीन के अनुसार काम',
    operatorRanking: 'ऑपरेटर रैंकिंग',
    noScorecardData: 'इस अवधि में कोई प्रिंटिंग लॉग नहीं मिला:',
    langSwitched: 'बॉट की भाषा **हिंदी** में सेट कर दी गई है। अब इस ग्रुप के सभी कमांड और ऑटो रिपोर्ट **हिंदी** में आएँगे।',
    langTip: 'कभी भी बदलें: `hindi` · `gujarati` · `english`',
    noNightLogs: 'नाइट शिफ्ट का कोई लॉग नहीं मिला:',
    scheduleTitle: 'EDP प्रिंटिंग बॉट — शेड्यूल और कमांड',
  },
  gu: {
    reportTitle: 'એલિટ ડિજિટલ પ્રિન્ટ્સ — પ્રિન્ટિંગ મોડ્યુલ રિપોર્ટ',
    morningReportTitle: 'એલિટ ડિજિટલ પ્રિન્ટ્સ — મોર્નિંગ શિફ્ટ પ્રિન્ટિંગ રિપોર્ટ',
    nightReportTitle: 'એલિટ ડિજિટલ પ્રિન્ટ્સ — નાઈટ શિફ્ટ પ્રિન્ટિંગ રિપોર્ટ',
    period: 'સમયગાળો',
    shift: 'શિફ્ટ',
    morningShift: 'મોર્નિંગ શિફ્ટ',
    nightShift: 'નાઈટ શિફ્ટ',
    allShifts: 'બધી શિફ્ટ',
    machineProduction: 'મશીન પ્રોડક્શન',
    jobCards: 'જોબ કાર્ડ',
    logs: 'લોગ્સ',
    wtdPrinted: 'અઠવાડિયું (WTD)',
    mtdPrinted: 'મહિનો (MTD)',
    operators: 'ઓપરેટર્સ',
    printConsumables: 'પ્રિન્ટ મટિરિયલ વપરાશ',
    paperUsed: 'પેપર વપરાશ',
    rolls: 'રોલ્સ',
    ink: 'ઇન્ક',
    lowStockTitle: 'ઓછો સ્ટોક એલર્ટ (ઓર્ડર આપવો જરૂરી)',
    paperStockTitle: 'પ્લોટર પેપર લાઇવ સ્ટોક',
    inkStockTitle: 'પ્રિન્ટિંગ ઇન્ક સ્ટોક અને વપરાશ',
    combinedStockTitle: 'પ્રિન્ટ મટિરિયલ — લાઇવ સ્ટોક અને એલર્ટ',
    noStockData: 'હજી સુધી પેપર કે ઇન્કની કોઈ એન્ટ્રી મળી નથી.',
    inStock: 'હાજર સ્ટોક',
    usedPeriod: 'આજનો વપરાશ',
    allStockHealthy: 'બધા ટ્રેક કરેલા પેપર અને ઇન્કનો સ્ટોક પૂરતો છે.',
    scorecardTitle: 'ઓપરેટર અને મશીન સ્કોરકાર્ડ',
    machineUtilization: 'મશીન મુજબ કામગીરી',
    operatorRanking: 'ઓપરેટર રેન્કિંગ',
    noScorecardData: 'આ સમયગાળામાં કોઈ પ્રિન્ટિંગ લોગ મળ્યા નથી:',
    langSwitched: 'બોટની ભાષા **ગુજરાતી** સેટ થઈ ગઈ છે. હવે આ ગ્રુપના બધા કમાન્ડ અને ઓટો રિપોર્ટ **ગુજરાતી**માં આવશે.',
    langTip: 'ગમે ત્યારે બદલો: `hindi` · `gujarati` · `english`',
    noNightLogs: 'નાઈટ શિફ્ટનો કોઈ લોગ મળ્યો નથી:',
    scheduleTitle: 'EDP પ્રિન્ટિંગ બોટ — શેડ્યૂલ અને કમાન્ડ',
  },
};

function tLocale(lang, key) {
  const code = normalizeLangCode(lang) || 'en';
  return (BOT_LOCALES[code] && BOT_LOCALES[code][key]) || BOT_LOCALES.en[key] || key;
}

function translateShiftLabel(shiftLabel, lang) {
  const raw = String(shiftLabel || '').toLowerCase();
  if (raw.includes('morning')) return tLocale(lang, 'morningShift');
  if (raw.includes('night')) return tLocale(lang, 'nightShift');
  return tLocale(lang, 'allShifts');
}

async function getRoomLanguage(roomId) {
  const key = String(roomId || '').trim();
  if (!key) return 'en';
  try {
    const redis = typeof getRedisClient === 'function' ? getRedisClient() : null;
    if (redis && typeof redis.get === 'function') {
      const val = await redis.get(`edp_printing_bot:lang:${key}`);
      const norm = normalizeLangCode(val);
      if (norm) {
        _roomLanguageCache.set(key, norm);
        return norm;
      }
    }
  } catch (_) {}
  return _roomLanguageCache.get(key) || 'en';
}

async function setRoomLanguage(roomId, langCode) {
  const key = String(roomId || '').trim();
  const norm = normalizeLangCode(langCode) || 'en';
  if (!key) return norm;
  _roomLanguageCache.set(key, norm);
  try {
    const redis = typeof getRedisClient === 'function' ? getRedisClient() : null;
    if (redis && typeof redis.set === 'function') {
      await redis.set(`edp_printing_bot:lang:${key}`, norm, 'EX', 60 * 60 * 24 * 180);
    }
  } catch (_) {}
  return norm;
}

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

function formatLowStockLines(consumables, lang = 'en') {
  const alerts = (consumables && Array.isArray(consumables.lowAlerts)) ? consumables.lowAlerts : [];
  if (alerts.length === 0) return [];
  const leftWord = lang === 'hi' ? 'शेष' : lang === 'gu' ? 'બાકી' : 'left';
  const minWord = lang === 'hi' ? 'न्यूनतम' : lang === 'gu' ? 'મર્યાદા' : 'Min';
  const lines = ['', `⚠️ **${tLocale(lang, 'lowStockTitle')}:**`];
  alerts.slice(0, 8).forEach((a) => {
    const detail = a.balanceStr
      ? `**${a.balanceStr}** ${leftWord} (${minWord}: <= ${a.thresholdStr})`
      : a.detail;
    lines.push(`   • **${a.label}**: ${detail}`);
  });
  return lines;
}

function formatExecutiveSummaryChatMessage({
  title,
  periodLabel,
  shiftBadge,
  summary,
  lowAlerts = null,
  lang = 'en',
  note = '',
}) {
  const s = summary || {};
  const shiftText = translateShiftLabel(shiftBadge, lang);
  let resolvedTitle = title;
  if (!resolvedTitle || lang !== 'en') {
    const lowerTitle = String(title || '').toLowerCase();
    if (lowerTitle.includes('night')) resolvedTitle = tLocale(lang, 'nightReportTitle');
    else if (lowerTitle.includes('morning')) resolvedTitle = tLocale(lang, 'morningReportTitle');
    else resolvedTitle = tLocale(lang, 'reportTitle');
  }

  const lines = [
    `🏭 **${resolvedTitle}**`,
    `📅 **${tLocale(lang, 'period')}:** ${periodLabel} · 🕒 **${tLocale(lang, 'shift')}:** ${shiftText}`,
    '',
    `🖨️ **${tLocale(lang, 'machineProduction')}:** **${fmtMtr(s.totalMachinePrintedMtr)}** *(${s.totalMachineJobCardCount || 0} ${tLocale(lang, 'jobCards')} · ${s.detailedPrintLogsCount || 0} ${tLocale(lang, 'logs')})*`,
    `   • Grando: **${fmtMtr(s.grandoTotal)}** *(1P: ${fmtMtr(s.grando1Pass)} | 2P: ${fmtMtr(s.grando2Pass)})*`,
    `   • Printdot: **${fmtMtr(s.printdotTotal)}** *(1P: ${fmtMtr(s.printdot1Pass)} | 2P: ${fmtMtr(s.printdot2Pass)})*`,
    `   • ${tLocale(lang, 'wtdPrinted')}: **${fmtMtr(s.wtdMachinePrintedMtr)}** | ${tLocale(lang, 'mtdPrinted')}: **${fmtMtr(s.mtdMachinePrintedMtr)}**`,
  ];

  if (Array.isArray(s.operatorSummaryRows) && s.operatorSummaryRows.length > 0) {
    lines.push(
      `👷 **${tLocale(lang, 'operators')}:** ${s.operatorSummaryRows
        .slice(0, 6)
        .map((op) => `${op.operatorName} (${fmtMtr(op.totalMtr)})`)
        .join(' · ')}`
    );
  }

  if (Number(s.grandTotPaperAll || 0) > 0 || Number(s.grandTotInkAll || 0) > 0) {
    lines.push(
      `📜 **${tLocale(lang, 'printConsumables')}:** ${tLocale(lang, 'paperUsed')} **${fmtMtr(s.grandTotPaperAll)}** (${Number(s.grandTotPaperRolls || 0).toFixed(1)} ${tLocale(lang, 'rolls')}) · ${tLocale(lang, 'ink')} **${Number(s.grandTotInkAll || 0).toFixed(2)} Ltr**`
    );
  }

  const alertBlock = formatLowStockLines({ lowAlerts: lowAlerts || s.lowAlerts || [] }, lang);
  if (alertBlock.length > 0) {
    lines.push(...alertBlock);
  }

  if (note) {
    lines.push('', `ℹ️ ${note}`);
  }
  return lines.join('\n');
}

function parseEdpPaperTx(t) {
  const mRaw = String(t.materialName || '').trim();
  const mLower = mRaw.toLowerCase();
  const isPaper = /^(a\+\+|a\+|a)$/i.test(mRaw) || /sublimation|butter\s*paper|\bpaper\b/i.test(mLower);
  if (!isPaper) return null;

  let grade = 'A++';
  if (mLower.includes('butter')) {
    grade = 'Butter Paper';
  } else {
    const combined = `${mRaw} ${t.paperQuality || ''}`.toLowerCase();
    if (combined.includes('a++')) grade = 'A++';
    else if (combined.includes('a+')) grade = 'A+';
    else if (/\ba\b/i.test(combined) || combined.includes('(a)')) grade = 'A';
  }

  const pm = String(t.panna || '').match(/\d+/);
  const pannaWidth = pm ? pm[0] : '58';
  const rolls = Number(t.qty) || 0;
  const mtr = Number(t.meters) || Number(t.totalMeters) || (rolls * (Number(t.metersPerRoll) || 0)) || 0;
  return { grade, panna: pannaWidth, rolls, mtr, isInward: t.type === 'INWARD' };
}

function parseEdpInkTx(t) {
  const mRaw = String(t.materialName || '').trim();
  const mLower = mRaw.toLowerCase();
  if (!mLower.includes('ink') && !mLower.includes('grando') && !mLower.includes('printdot')) {
    return null;
  }
  const machine = mLower.includes('printdot') ? 'PRINTDOT' : 'GRANDO';
  const col = String(t.color || '').toLowerCase();
  let colorName = 'Other';
  if (mLower.includes('cyan') || col.includes('cyan') || col === 'c') colorName = 'Cyan (C)';
  else if (mLower.includes('magenta') || col.includes('magenta') || col === 'm') colorName = 'Magenta (M)';
  else if (mLower.includes('yellow') || col.includes('yellow') || col === 'y') colorName = 'Yellow (Y)';
  else if (mLower.includes('black') || col.includes('black') || col === 'k' || col === 'bk') colorName = 'Black (K)';

  const liters = (Number(t.qty) || 0) * (Number(t.canSize) || 1);
  return { machine, colorName, liters, isInward: t.type === 'INWARD' };
}

async function getPrintConsumablesSnapshot({ dateStart = '', dateEnd = '' } = {}) {
  const istToday = getIstComponents().ymd;
  const ds = dateStart || istToday;
  const de = dateEnd || ds;

  const compFilter = {
    $or: [
      { companyEntity: { $in: ['Elite Digital Print', 'Elite Digital Prints'] } },
      { companyEntity: { $exists: false } },
      { companyEntity: null },
      { companyEntity: '' },
    ],
  };

  const txs = await RawMaterialTransaction.find({
    $and: [
      compFilter,
      { materialName: /^(?:a\+\+|a\+|a)$|paper|sublimation|butter|grando|printdot|ink/i },
    ],
  })
    .select('type date materialName qty unit panna paperQuality color canSize meters metersPerRoll reorderLevel')
    .lean();

  const paperMap = new Map();
  const inkMap = new Map();
  const GRADE_ORDER = { 'A++': 1, 'A+': 2, A: 3, 'Butter Paper': 4 };

  const inPeriodYmd = (dtVal) => {
    if (!dtVal) return false;
    const ymd = getIstComponents(dtVal).ymd;
    return ymd >= ds && ymd <= de;
  };

  txs.forEach((t) => {
    const inPeriod = inPeriodYmd(t.date);
    const ink = parseEdpInkTx(t);
    if (ink) {
      const k = `${ink.machine}|||${ink.colorName}`;
      if (!inkMap.has(k)) {
        inkMap.set(k, {
          machine: ink.machine,
          colorName: ink.colorName,
          inwardLtr: 0,
          outwardLtr: 0,
          closingLtr: 0,
          periodOutLtr: 0,
          thresholdLtr: DEFAULT_INK_REORDER_LTR,
          isLow: false,
        });
      }
      const b = inkMap.get(k);
      if (Number(t.reorderLevel) > 0) b.thresholdLtr = Math.max(b.thresholdLtr, Number(t.reorderLevel));
      if (ink.isInward) {
        b.inwardLtr += ink.liters;
      } else {
        b.outwardLtr += ink.liters;
        if (inPeriod) b.periodOutLtr += ink.liters;
      }
      return;
    }

    const paper = parseEdpPaperTx(t);
    if (paper) {
      const k = `${paper.grade}|||${paper.panna}`;
      if (!paperMap.has(k)) {
        paperMap.set(k, {
          grade: paper.grade,
          panna: paper.panna,
          inwardRolls: 0,
          outwardRolls: 0,
          closingRolls: 0,
          closingMtr: 0,
          periodOutRolls: 0,
          periodOutMtr: 0,
          thresholdRolls: DEFAULT_PAPER_REORDER_ROLLS,
          isLow: false,
        });
      }
      const b = paperMap.get(k);
      if (Number(t.reorderLevel) > 0) b.thresholdRolls = Math.max(b.thresholdRolls, Number(t.reorderLevel));
      if (paper.isInward) {
        b.inwardRolls += paper.rolls;
        b.closingMtr += paper.mtr;
      } else {
        b.outwardRolls += paper.rolls;
        b.closingMtr -= paper.mtr;
        if (inPeriod) {
          b.periodOutRolls += paper.rolls;
          b.periodOutMtr += paper.mtr;
        }
      }
    }
  });

  const lowAlerts = [];

  const paperRows = Array.from(paperMap.values())
    .map((b) => {
      const closingRolls = b.inwardRolls - b.outwardRolls;
      const isLow = b.inwardRolls > 0 && closingRolls <= b.thresholdRolls;
      if (isLow) {
        const unitLbl = closingRolls === 1 ? 'Roll' : 'Rolls';
        lowAlerts.push({
          kind: 'paper',
          label: `${b.grade} ${b.panna}" Paper`,
          balanceStr: `${closingRolls} ${unitLbl}`,
          thresholdStr: `${b.thresholdRolls} R`,
          detail: `**${closingRolls} ${unitLbl}** left (Threshold: <= ${b.thresholdRolls} R)`,
        });
      }
      return { ...b, closingRolls, closingMtr: Math.max(0, b.closingMtr), isLow };
    })
    .filter((r) => r.inwardRolls > 0 || r.outwardRolls > 0)
    .sort((a, b) => (GRADE_ORDER[a.grade] || 99) - (GRADE_ORDER[b.grade] || 99) || (parseInt(a.panna, 10) || 0) - (parseInt(b.panna, 10) || 0));

  const inkRows = Array.from(inkMap.values())
    .map((b) => {
      const closingLtr = b.inwardLtr - b.outwardLtr;
      const isLow = b.inwardLtr > 0 && closingLtr <= b.thresholdLtr;
      if (isLow) {
        lowAlerts.push({
          kind: 'ink',
          label: `${b.machine} ${b.colorName}`,
          balanceStr: `${closingLtr.toFixed(1)} Ltr`,
          thresholdStr: `${b.thresholdLtr} L`,
          detail: `**${closingLtr.toFixed(1)} Ltr** left (Threshold: <= ${b.thresholdLtr} L)`,
        });
      }
      return { ...b, closingLtr, isLow };
    })
    .sort((a, b) => a.machine.localeCompare(b.machine) || a.colorName.localeCompare(b.colorName));

  return { dateStart: ds, dateEnd: de, paperRows, inkRows, lowAlerts };
}

function formatConsumablesMessage({ consumables, focus = 'all', lang = 'en' }) {
  const { paperRows = [], inkRows = [], lowAlerts = [] } = consumables || {};
  const heading =
    focus === 'paper'
      ? `📜 **${tLocale(lang, 'paperStockTitle')}**`
      : focus === 'ink'
        ? `🎨 **${tLocale(lang, 'inkStockTitle')}**`
        : `📦 **${tLocale(lang, 'combinedStockTitle')}**`;

  const lines = [heading];

  if (focus !== 'ink') {
    if (paperRows.length > 0) {
      lines.push('', `**📜 Plotter / Sublimation Paper:**`);
      paperRows.forEach((p) => {
        const flag = p.isLow ? ' ⚠️ LOW' : '';
        const usedBit = p.periodOutRolls > 0 ? ` · ${tLocale(lang, 'usedPeriod')}: ${p.periodOutRolls} R` : '';
        lines.push(`• **${p.grade} (${p.panna}")**: **${p.closingRolls} ${tLocale(lang, 'rolls')}** (${Math.round(p.closingMtr).toLocaleString('en-IN')} m)${usedBit}${flag}`);
      });
    } else if (focus === 'paper') {
      lines.push('', `ℹ️ ${tLocale(lang, 'noStockData')}`);
    }
  }

  if (focus !== 'paper') {
    if (inkRows.length > 0) {
      lines.push('', `**🎨 Ink Stock & Consumption:**`);
      inkRows.forEach((ink) => {
        const flag = ink.isLow ? ' ⚠️ LOW' : '';
        const balStr =
          ink.inwardLtr > 0
            ? `**${ink.closingLtr.toFixed(1)} Ltr**`
            : `Used total: **${ink.outwardLtr.toFixed(1)} Ltr**`;
        const todayStr = ink.periodOutLtr > 0 ? ` · ${tLocale(lang, 'usedPeriod')}: ${ink.periodOutLtr.toFixed(1)} Ltr` : '';
        lines.push(`• **${ink.machine} ${ink.colorName}**: ${balStr}${todayStr}${flag}`);
      });
    } else if (focus === 'ink') {
      lines.push('', `ℹ️ ${tLocale(lang, 'noStockData')}`);
    }
  }

  if (paperRows.length === 0 && inkRows.length === 0 && focus === 'all') {
    lines.push('', `ℹ️ ${tLocale(lang, 'noStockData')}`);
  } else if (lowAlerts.length > 0) {
    lines.push(...formatLowStockLines(consumables, lang));
  } else {
    lines.push('', `✅ ${tLocale(lang, 'allStockHealthy')}`);
  }

  return lines.join('\n');
}

function resolveScorecardWindow(periodKey = 'today', now = new Date()) {
  const ist = getIstComponents(now);
  const todayYmd = ist.ymd;
  const yesterdayYmd = addDaysToYmd(todayYmd, -1);
  const distToMonday = (ist.dayOfWeek + 6) % 7;

  if (periodKey === 'yesterday') {
    return { periodKey, dateStart: yesterdayYmd, dateEnd: yesterdayYmd, label: formatDisplayDate(yesterdayYmd) };
  }
  if (periodKey === 'last_week') {
    const lastSun = addDaysToYmd(todayYmd, -distToMonday - 1);
    const lastMon = addDaysToYmd(lastSun, -6);
    return { periodKey, dateStart: lastMon, dateEnd: lastSun, label: `${formatDisplayDate(lastMon)} – ${formatDisplayDate(lastSun)}` };
  }
  if (periodKey === 'current_week') {
    const curMon = addDaysToYmd(todayYmd, -distToMonday);
    return { periodKey, dateStart: curMon, dateEnd: todayYmd, label: `${formatDisplayDate(curMon)} – ${formatDisplayDate(todayYmd)}` };
  }
  if (periodKey === 'last_month') {
    const firstCurMonth = `${ist.year}-${String(ist.month).padStart(2, '0')}-01`;
    const lastDayPrevMonth = addDaysToYmd(firstCurMonth, -1);
    const firstPrevMonth = `${lastDayPrevMonth.slice(0, 7)}-01`;
    return { periodKey, dateStart: firstPrevMonth, dateEnd: lastDayPrevMonth, label: `${formatDisplayDate(firstPrevMonth)} – ${formatDisplayDate(lastDayPrevMonth)}` };
  }
  if (periodKey === 'current_month') {
    const firstCurMonth = `${ist.year}-${String(ist.month).padStart(2, '0')}-01`;
    return { periodKey, dateStart: firstCurMonth, dateEnd: todayYmd, label: `${formatDisplayDate(firstCurMonth)} – ${formatDisplayDate(todayYmd)}` };
  }
  return { periodKey: 'today', dateStart: todayYmd, dateEnd: todayYmd, label: formatDisplayDate(todayYmd) };
}

async function getOperatorMachineScorecard({ dateStart, dateEnd }) {
  const dsStart = new Date(`${dateStart}T00:00:00.000+05:30`);
  const deEnd = new Date(`${dateEnd}T23:59:59.999+05:30`);
  const dsUtc = new Date(`${dateStart}T00:00:00.000Z`);
  const deUtc = new Date(`${dateEnd}T23:59:59.999Z`);

  const logs = await JobPrintLog.find({
    $or: [
      { date: { $gte: dsStart, $lte: deEnd } },
      { date: { $gte: dsUtc, $lte: deUtc } },
      { date: { $gte: dateStart, $lte: dateEnd } },
    ],
  })
    .select('jobNo machineName pass meters shift operatorName date')
    .lean();

  const opMap = new Map();
  const machineMap = new Map();
  const globalJobs = new Set();
  let totalMtr = 0;

  logs.forEach((l) => {
    const mtr = Number(l.meters) || 0;
    const opName = String(l.operatorName || 'Unassigned').trim() || 'Unassigned';
    const mRaw = String(l.machineName || 'GRANDO').trim().toUpperCase();
    const machineKey = mRaw.includes('PRINTDOT') ? 'PRINTDOT' : mRaw.includes('GRANDO') ? 'GRANDO' : mRaw;
    const passStr = String(l.pass || '').toLowerCase();
    const is1Pass = passStr.includes('1') || passStr.includes('draft');
    const isNight = String(l.shift || '').toLowerCase().includes('night');

    totalMtr += mtr;
    if (l.jobNo) globalJobs.add(String(l.jobNo).trim());

    if (!opMap.has(opName)) {
      opMap.set(opName, {
        operatorName: opName,
        totalMtr: 0,
        logs: 0,
        jobNos: new Set(),
        grandoMtr: 0,
        printdotMtr: 0,
        pass1Mtr: 0,
        pass2Mtr: 0,
        morningMtr: 0,
        nightMtr: 0,
      });
    }
    const op = opMap.get(opName);
    op.totalMtr += mtr;
    op.logs += 1;
    if (l.jobNo) op.jobNos.add(String(l.jobNo).trim());
    if (machineKey === 'PRINTDOT') op.printdotMtr += mtr;
    else op.grandoMtr += mtr;
    if (is1Pass) op.pass1Mtr += mtr;
    else op.pass2Mtr += mtr;
    if (isNight) op.nightMtr += mtr;
    else op.morningMtr += mtr;

    if (!machineMap.has(machineKey)) {
      machineMap.set(machineKey, {
        machineName: machineKey,
        totalMtr: 0,
        logs: 0,
        jobNos: new Set(),
        pass1Mtr: 0,
        pass2Mtr: 0,
        morningMtr: 0,
        nightMtr: 0,
      });
    }
    const mach = machineMap.get(machineKey);
    mach.totalMtr += mtr;
    mach.logs += 1;
    if (l.jobNo) mach.jobNos.add(String(l.jobNo).trim());
    if (is1Pass) mach.pass1Mtr += mtr;
    else mach.pass2Mtr += mtr;
    if (isNight) mach.nightMtr += mtr;
    else mach.morningMtr += mtr;
  });

  const operators = Array.from(opMap.values())
    .map((o) => ({
      ...o,
      jobCardCount: o.jobNos.size,
      sharePct: totalMtr > 0 ? (o.totalMtr / totalMtr) * 100 : 0,
    }))
    .sort((a, b) => b.totalMtr - a.totalMtr);

  const machines = Array.from(machineMap.values())
    .map((m) => ({
      ...m,
      jobCardCount: m.jobNos.size,
      sharePct: totalMtr > 0 ? (m.totalMtr / totalMtr) * 100 : 0,
    }))
    .sort((a, b) => b.totalMtr - a.totalMtr);

  return {
    totalMtr,
    totalLogs: logs.length,
    totalJobCards: globalJobs.size,
    operators,
    machines,
  };
}

function formatScorecardMessage({ scorecard, label, lang = 'en' }) {
  const sc = scorecard || {};
  const lines = [
    `🏆 **${tLocale(lang, 'scorecardTitle')}**`,
    `📅 **${tLocale(lang, 'period')}:** ${label}`,
  ];

  if (!sc.totalLogs) {
    lines.push('', `ℹ️ ${tLocale(lang, 'noScorecardData')} ${label}.`);
    return lines.join('\n');
  }

  lines.push(
    `🖨️ **${tLocale(lang, 'machineProduction')}:** **${fmtMtr(sc.totalMtr)}** *(${sc.totalJobCards} ${tLocale(lang, 'jobCards')} · ${sc.totalLogs} ${tLocale(lang, 'logs')})*`,
    '',
    `**⚙️ ${tLocale(lang, 'machineUtilization')}:**`
  );
  (sc.machines || []).forEach((m) => {
    lines.push(
      `• **${m.machineName}**: **${fmtMtr(m.totalMtr)}** (${m.sharePct.toFixed(0)}%) · *1P: ${fmtMtr(m.pass1Mtr)} | 2P: ${fmtMtr(m.pass2Mtr)}*`
    );
  });

  lines.push('', `**👷 ${tLocale(lang, 'operatorRanking')}:**`);
  const medals = ['🥇', '🥈', '🥉'];
  (sc.operators || []).forEach((op, idx) => {
    const prefix = medals[idx] || `${idx + 1}.`;
    lines.push(
      `${prefix} **${op.operatorName}** — **${fmtMtr(op.totalMtr)}** (${op.sharePct.toFixed(0)}%) · *${op.jobCardCount} ${tLocale(lang, 'jobCards')} · G: ${fmtMtr(op.grandoMtr)} | P: ${fmtMtr(op.printdotMtr)}*`
    );
  });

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
  lang = '',
  note = '',
  io = null,
}) {
  const room = await ensureEdpPrintingGroup();
  const activeLang = normalizeLangCode(lang) || (await getRoomLanguage(room._id));
  if (reportKey) {
    const ok = await acquireReportPostLock(room._id, reportKey);
    if (!ok) {
      logger.info(`[EdpPrintingBot] Skipping duplicate auto-report for key "${reportKey}".`);
      return null;
    }
  }

  const [{ pdfBuffer, summary }, consumables] = await Promise.all([
    generateCombinedExecutiveReport({
      query: {
        dateStart,
        dateEnd,
        reports: 'machine',
        shift,
        shiftFilterMode,
        shiftLabel,
        startTime,
        stopTime,
        overnightStartIso,
        overnightEndIso,
      },
      collectPdf: !skipPdf,
    }),
    getPrintConsumablesSnapshot({ dateStart, dateEnd }).catch(() => ({ lowAlerts: [] })),
  ]);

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
    lowAlerts: consumables.lowAlerts,
    lang: activeLang,
    note,
  });

  return postToEdpPrintingGroup({
    content,
    replyTo,
    attachment,
    activityMeta: {
      action: 'EDP_EXEC_SUMMARY_REPORT',
      module: 'Printing',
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

  const cleanRaw = text.replace(/^\/+/, '').trim();
  const ist = getIstComponents();
  const todayYmd = ist.ymd;
  const yesterdayYmd = addDaysToYmd(todayYmd, -1);

  // Explicit or conversational language switches: "hindi", "bdhu hindi ma aap", "set lang gujarati", "english"
  if (/^(?:(?:set\s+|lang(?:uage)?\s+|switch\s+to\s+|bdhu\s+|sab\s+|all\s+)?(?:hindi|हिंदी|हिन्दी)(?:\s+(?:ma|me|mein|mode)(?:\s+aap|\s+apo|\s+do)?)?)$/i.test(cleanRaw)) {
    return { type: 'set_lang', lang: 'hi' };
  }
  if (/^(?:(?:set\s+|lang(?:uage)?\s+|switch\s+to\s+|bdhu\s+|sab\s+|all\s+)?(?:gujarati|guj|ગુજરાતી)(?:\s+(?:ma|me|mein|mode)(?:\s+aap|\s+apo|\s+do)?)?)$/i.test(cleanRaw)) {
    return { type: 'set_lang', lang: 'gu' };
  }
  if (/^(?:(?:set\s+|lang(?:uage)?\s+|switch\s+to\s+)?(?:english|eng)(?:\s+mode)?)$/i.test(cleanRaw)) {
    return { type: 'set_lang', lang: 'en' };
  }

  // Inline language modifier e.g. "report hindi", "operators gujarati", "paper hi"
  let inlineLang = null;
  if (/(?:\bin\s+|\b)(?:hindi|हिंदी|हिन्दी|hi)\b/i.test(cleanRaw)) inlineLang = 'hi';
  else if (/(?:\bin\s+|\b)(?:gujarati|guj|ગુજરાતી|gu)\b/i.test(cleanRaw)) inlineLang = 'gu';
  else if (/(?:\bin\s+|\b)(?:english|eng|en)\b/i.test(cleanRaw)) inlineLang = 'en';

  const clean = cleanRaw
    .replace(/\b(?:in\s+)?(?:hindi|gujarati|guj|english|eng|hi|gu|en)\b/gi, ' ')
    .replace(/(?:हिंदी|हिन्दी|ગુજરાતી)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const lower = clean.toLowerCase();
  if (!lower) return null;

  if (/^(?:status|schedule|info)$/i.test(lower)) {
    return { type: 'status', lang: inlineLang };
  }
  if (/^(?:queue|machine\s+queue|machine\s+status|machines\s+status)$/i.test(lower)) {
    return { type: 'queue', lang: inlineLang };
  }
  if (/^(?:checklist|shift\s+checklist|meter|meters|electricity|ink\s*lock)(?:\s+(morning|night))?(?:\s+(today|yesterday|\d{1,4}[-/]\d{1,2}[-/]\d{1,4}))?$/i.test(lower)
    || /^(?:morning|night)\s+(?:checklist|shift\s+checklist|meter|meters|electricity)(?:\s+(today|yesterday|\d{1,4}[-/]\d{1,2}[-/]\d{1,4}))?$/i.test(lower)) {
    const shiftMatch = lower.match(/\b(morning|night)\b/i);
    const dateTokenMatch = lower.match(/(\d{1,4}[-/]\d{1,2}[-/]\d{1,4})/);
    let targetDate = null;
    if (dateTokenMatch) {
      targetDate = normalizeDateToken(dateTokenMatch[1]);
    } else if (/\byesterday\b/i.test(lower)) {
      targetDate = yesterdayYmd;
    } else if (/\btoday\b/i.test(lower)) {
      targetDate = todayYmd;
    }
    return {
      type: 'checklist',
      shift: shiftMatch ? (shiftMatch[1].toLowerCase() === 'night' ? 'Night' : 'Morning') : null,
      date: targetDate,
      lang: inlineLang,
    };
  }
  if (/^(?:paper(?:\s+stock)?|rolls|पेपर|કાગળ)$/i.test(lower)) {
    return { type: 'stock', focus: 'paper', lang: inlineLang };
  }
  if (/^(?:ink(?:\s+stock)?|cmyk|इंक|શાહી)$/i.test(lower)) {
    return { type: 'stock', focus: 'ink', lang: inlineLang };
  }
  if (/^(?:stock|consumables|low\s+stock|reorder|स्टॉक|સ્ટોક)$/i.test(lower)) {
    return { type: 'stock', focus: 'all', lang: inlineLang };
  }

  // Operator & Machine Scorecard commands
  if (/^(?:scorecard\s+(?:current|this)\s+week|(?:current|this)\s+week\s+(?:scorecard|operators?)|operators?\s+(?:current|this)\s+week|scorecard\s+wtd)$/i.test(lower)) {
    return { type: 'scorecard', periodKey: 'current_week', lang: inlineLang };
  }
  if (/^(?:scorecard\s+(?:current|this)\s+month|(?:current|this)\s+month\s+(?:scorecard|operators?)|operators?\s+(?:current|this)\s+month|scorecard\s+mtd)$/i.test(lower)) {
    return { type: 'scorecard', periodKey: 'current_month', lang: inlineLang };
  }
  if (/^(?:scorecard\s+(?:last\s+)?week|(?:last\s+)?week\s+(?:scorecard|operators?)|operators?\s+(?:last\s+)?week|weekly\s+scorecard)$/i.test(lower)) {
    return { type: 'scorecard', periodKey: 'last_week', lang: inlineLang };
  }
  if (/^(?:scorecard\s+(?:last\s+)?month|(?:last\s+)?month\s+(?:scorecard|operators?)|operators?\s+(?:last\s+)?month|monthly\s+scorecard)$/i.test(lower)) {
    return { type: 'scorecard', periodKey: 'last_month', lang: inlineLang };
  }
  if (/^(?:operators?(?:\s+today)?|operator\s+scorecard|scorecard(?:\s+today)?|leaderboard|machines?)$/i.test(lower)) {
    return { type: 'scorecard', periodKey: 'today', lang: inlineLang };
  }
  if (/^(?:scorecard|operators?)\s+yesterday$/i.test(lower)) {
    return { type: 'scorecard', periodKey: 'yesterday', lang: inlineLang };
  }

  if (/^(?:summary|kpi|kpis)$/i.test(lower)) {
    return { type: 'report', dateStart: todayYmd, dateEnd: todayYmd, shiftMode: 'all', skipPdf: true, lang: inlineLang };
  }
  if (/^(?:report|today|executive\s+summary|daily\s+report)$/i.test(lower)) {
    return { type: 'report', dateStart: todayYmd, dateEnd: todayYmd, shiftMode: 'all', skipPdf: false, lang: inlineLang };
  }
  if (/^yesterday(?:\s+report)?$/i.test(lower)) {
    return { type: 'report', dateStart: yesterdayYmd, dateEnd: yesterdayYmd, shiftMode: 'all', skipPdf: false, lang: inlineLang };
  }
  if (/^(?:week|wtd)(?:\s+report)?$/i.test(lower)) {
    const distToMonday = (ist.dayOfWeek + 6) % 7;
    const weekStart = addDaysToYmd(todayYmd, -distToMonday);
    return { type: 'report', dateStart: weekStart, dateEnd: todayYmd, shiftMode: 'all', skipPdf: false, lang: inlineLang };
  }
  if (/^(?:month|mtd)(?:\s+report)?$/i.test(lower)) {
    const monthStart = `${ist.year}-${String(ist.month).padStart(2, '0')}-01`;
    return { type: 'report', dateStart: monthStart, dateEnd: todayYmd, shiftMode: 'all', skipPdf: false, lang: inlineLang };
  }
  if (/^morning(?:\s+shift)?(?:\s+today)?(?:\s+report)?$/i.test(lower)) {
    return { type: 'report', dateStart: todayYmd, dateEnd: todayYmd, shiftMode: 'morning', skipPdf: false, lang: inlineLang };
  }
  if (/^morning(?:\s+shift)?\s+yesterday$/i.test(lower)) {
    return { type: 'report', dateStart: yesterdayYmd, dateEnd: yesterdayYmd, shiftMode: 'morning', skipPdf: false, lang: inlineLang };
  }
  if (/^night(?:\s+shift)?(?:\s+(?:report|today|yesterday|latest))?$/i.test(lower)) {
    return { type: 'night_check', targetYmd: yesterdayYmd, endYmd: todayYmd, lang: inlineLang };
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
        lang: inlineLang,
      };
    }
  }

  const singleDate = normalizeDateToken(stripped);
  if (singleDate) {
    return { type: 'report', dateStart: singleDate, dateEnd: singleDate, shiftMode: shiftModifier, skipPdf: false, lang: inlineLang };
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
      const attachmentUrl = String(attachment?.fileUrl || attachment?.url || '').trim();
      const text = String(message.content || '').trim();
      if (isManualOrHelpDocument({ attachment, content: text })) return;

      if (!attachmentUrl && isHelpOrManualCommand(text)) {
        await handleManualOrHelpCommand({ room, message, io });
        return;
      }

      const cmd = parseEdpPrintingCommand(text);
      if (!cmd) return;

      if (cmd.type === 'set_lang') {
        const savedLang = await setRoomLanguage(room._id, cmd.lang);
        await postToEdpPrintingGroup({
          content: `🌐 ${tLocale(savedLang, 'langSwitched')}\n${tLocale(savedLang, 'langTip')}`,
          replyTo: message._id,
          io,
        });
        return;
      }

      const activeLang = cmd.lang || (await getRoomLanguage(room._id));

      if (cmd.type === 'status') {
        await postToEdpPrintingGroup({
          content: [
            `🏭 **${tLocale(activeLang, 'scheduleTitle')}**`,
            `• 🌙 **Mon–Sat 9:30 PM IST:** Morning Shift Printing Report + PDF`,
            `• ☀️ **9:30 AM IST:** Overnight Night Shift Report + PDF *(only if Night Shift ran)*`,
            '',
            `💬 **Commands:**`,
            `• \`report\` / \`today\` · \`morning\` · \`night\` · \`yesterday\` · \`week\` · \`month\``,
            `• \`summary\` *(fast text KPIs)* · \`paper\` · \`ink\` · \`stock\``,
            `• \`checklist\` · \`checklist morning\` · \`checklist night\` · \`checklist yesterday\` · \`checklist 14-12-2026\` · \`meter\` · \`ink lock\``,
            `• \`queue\` *(live GRANDO / PRINTDOT machine status & queue)*`,
            `• \`operators\` · \`scorecard week\` · \`scorecard current week\` · \`scorecard month\` · \`scorecard current month\``,
            `• 🌐 **Language:** \`hindi\` · \`gujarati\` · \`english\` *(or add e.g. \`report hindi\`)*`,
          ].join('\n'),
          replyTo: message._id,
          io,
        });
        return;
      }

      if (cmd.type === 'queue') {
        const states = await PrintMachineState.find({}).sort({ machineName: 1 }).lean();
        const pendingCards = await JobCard.find({
          department: { $in: ['digital_print', 'Elite Digital Print', ''] },
          printStatus: { $ne: 'Printing Done' },
        })
          .select('jobNo machineName party pendingPrintMtr totalMtr printMtr queuePriority queueOrder pass')
          .lean();

        const grouped = {};
        let unassignedCount = 0;
        let unassignedMtr = 0;
        pendingCards.forEach((j) => {
          const mtr = j.pendingPrintMtr != null && Number(j.pendingPrintMtr) > 0
            ? Number(j.pendingPrintMtr)
            : Math.max(0, (Number(j.totalMtr) || 0) - (Number(j.printMtr) || 0));
          const mach = String(j.machineName || '').trim().toUpperCase();
          if (!mach) {
            unassignedCount += 1;
            unassignedMtr += mtr;
          } else {
            if (!grouped[mach]) grouped[mach] = [];
            grouped[mach].push({ ...j, pendingMtr: mtr });
          }
        });

        const lines = ['🖨️ **LIVE MACHINE STATUS & QUEUE:**'];
        const machineNames = Array.from(new Set(['GRANDO', 'PRINTDOT', ...states.map((s) => s.machineName.toUpperCase())]));
        machineNames.forEach((m) => {
          const st = states.find((s) => String(s.machineName).toUpperCase() === m);
          const q = grouped[m] || [];
          const qMtr = q.reduce((s, x) => s + x.pendingMtr, 0);
          const statusStr = st?.status || 'Idle';
          const activeStr = st?.status === 'Running' && st?.activeJobNo ? ` (#${st.activeJobNo})` : '';
          lines.push(`• **${m}:** ${statusStr}${activeStr} · Queue: **${q.length} jobs** (${qMtr.toFixed(0)} m)`);
          q.slice(0, 3).forEach((j, idx) => {
            lines.push(`   ${idx + 1}. #${j.jobNo} [${j.queuePriority || 'Normal'}] · ${j.party || 'Party'} · ${j.pendingMtr.toFixed(0)}m (${j.pass || '1P'})`);
          });
        });
        lines.push(`• **Unassigned Pending:** ${unassignedCount} jobs (${unassignedMtr.toFixed(0)} m)`);
        await postToEdpPrintingGroup({ content: lines.join('\n'), replyTo: message._id, io });
        return;
      }

      if (cmd.type === 'checklist') {
        const query = {};
        if (cmd.date) query.date = cmd.date;
        if (cmd.shift) query.shift = cmd.shift;

        let checklistDoc = null;
        if (Object.keys(query).length > 0) {
          checklistDoc = await PrintShiftChecklist.findOne(query).sort({ updated_at: -1, created_at: -1 }).lean();
        } else {
          const todayIst = getIstComponents().ymd;
          checklistDoc = await PrintShiftChecklist.findOne({ date: todayIst }).sort({ updated_at: -1, created_at: -1 }).lean()
            || await PrintShiftChecklist.findOne({}).sort({ date: -1, updated_at: -1, created_at: -1 }).lean();
        }

        if (!checklistDoc) {
          await postToEdpPrintingGroup({
            content: `ℹ️ No Digital Printing Shift Checklist found${cmd.date ? ` for **${cmd.date}**` : ''}${cmd.shift ? ` (${cmd.shift} Shift)` : ''}. Submit it in **Printing Department → Shift Checklist & Meters**.`,
            replyTo: message._id,
            io,
          });
          return;
        }

        const stageTitle = checklistDoc.stage === 'completed'
          ? 'END SHIFT / COMPLETED'
          : checklistDoc.stage === 'start_submitted'
            ? 'START SHIFT'
            : 'DRAFT';
        const summary = buildShiftChecklistChatSummary(checklistDoc, stageTitle);
        await postToEdpPrintingGroup({ content: summary, replyTo: message._id, io });
        return;
      }

      if (cmd.type === 'stock') {
        const consumables = await getPrintConsumablesSnapshot();
        await postToEdpPrintingGroup({
          content: formatConsumablesMessage({ consumables, focus: cmd.focus || 'all', lang: activeLang }),
          replyTo: message._id,
          io,
        });
        return;
      }

      if (cmd.type === 'scorecard') {
        const win = resolveScorecardWindow(cmd.periodKey || 'today');
        const scorecard = await getOperatorMachineScorecard({ dateStart: win.dateStart, dateEnd: win.dateEnd });
        await postToEdpPrintingGroup({
          content: formatScorecardMessage({ scorecard, label: win.label, lang: activeLang }),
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
            content: `ℹ️ ${tLocale(activeLang, 'noNightLogs')} **${formatDisplayDate(cmd.targetYmd)} Night → ${formatDisplayDate(cmd.endYmd)} 9:30 AM**.`,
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
          lang: activeLang,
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
          lang: activeLang,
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
  normalizeLangCode,
  getRoomLanguage,
  setRoomLanguage,
  parseEdpPrintingCommand,
  formatExecutiveSummaryChatMessage,
  formatConsumablesMessage,
  formatScorecardMessage,
  getPrintConsumablesSnapshot,
  resolveScorecardWindow,
  getOperatorMachineScorecard,
  ensureEdpPrintingGroup,
  findNightShiftActivity,
  postScheduledMorningShiftReport,
  postScheduledNightShiftReportIfActive,
  postExecutiveSummaryReportToGroup,
  postToEdpPrintingGroup,
  processEdpPrintingMessage,
};
