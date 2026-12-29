const FabricChallan = require('../db/models/fabricChallan.model');
const FabricTransaction = require('../db/models/fabricTransaction.model');
const JobCard = require('../db/models/jobCard.model');
const {
  stripJobPrefix,
  extractJobDigits,
  parseJobNoTokens,
  jobsMatch,
  getJobCardBenchmarkMtr,
  computeChallanContributionForJob,
} = require('../utils/challanMultiJobAllocation');
const path = require('path');
const fs = require('fs');
const axios = require('axios');
const sharp = require('sharp');

const _challanListCache = new Map();
const _challanListInFlight = new Map();
const CHALLAN_LIST_CACHE_TTL_MS = 10000;

function invalidateChallanListCache() {
  _challanListCache.clear();
  _challanListInFlight.clear();
}

async function withChallanListCache(cacheKey, loader) {
  const hit = _challanListCache.get(cacheKey);
  if (hit && Date.now() - hit.ts < CHALLAN_LIST_CACHE_TTL_MS) {
    return hit.data;
  }
  if (_challanListInFlight.has(cacheKey)) {
    return _challanListInFlight.get(cacheKey);
  }
  const p = loader()
    .then((data) => {
      _challanListCache.set(cacheKey, { ts: Date.now(), data });
      if (_challanListCache.size > 50) {
        _challanListCache.delete(_challanListCache.keys().next().value);
      }
      return data;
    })
    .finally(() => {
      _challanListInFlight.delete(cacheKey);
    });
  _challanListInFlight.set(cacheKey, p);
  return p;
}

// ── In-Memory Fast Cache for Challan Artwork Buffers (prevents duplicate network fetches) ──
const challanImageBufferCache = new Map();
const CHALLAN_IMG_CACHE_TTL = 30 * 60 * 1000; // 30 minutes

async function resolveChallanImageBuffer(urlOrPath, designNameHint = '') {
  if (!urlOrPath && !designNameHint) return null;
  const str = urlOrPath ? String(urlOrPath).trim() : '';
  const dHint = designNameHint ? String(designNameHint).trim() : '';
  const cacheKey = `${str}::${dHint}`;

  const cached = challanImageBufferCache.get(cacheKey);
  if (cached && (Date.now() - cached.time < CHALLAN_IMG_CACHE_TTL)) {
    return cached.buffer;
  }

  const ensureJpegBuffer = async (bufferOrFile) => {
    if (!bufferOrFile) return null;
    try {
      return await sharp(bufferOrFile).jpeg({ quality: 88 }).toBuffer();
    } catch (sharpErr) {
      return Buffer.isBuffer(bufferOrFile) ? bufferOrFile : null;
    }
  };

  // 1. Data URLs
  if (str.startsWith('data:image/')) {
    try {
      const base64Data = str.split(',')[1];
      if (base64Data) {
        const rawBuf = Buffer.from(base64Data, 'base64');
        const res = await ensureJpegBuffer(rawBuf);
        challanImageBufferCache.set(cacheKey, { buffer: res, time: Date.now() });
        return res;
      }
    } catch (e) {}
  }

  // 2. Local filesystem check
  if (str) {
    let filename = str.replace(/^.*\/designs\//, '').replace(/^\/designs\//, '').trim();
    try { filename = decodeURIComponent(filename); } catch (e) {}

    const possibleDirs = [
      path.join(__dirname, '../../elite_edition_images'),
      path.join(__dirname, '../../../elite_edition_images'),
      '/home/ubuntu/elite_edition_images',
      path.join(__dirname, '../elite_edition_images'),
      path.join(__dirname, '../../Digital print'),
      path.join(__dirname, '../../../Digital print'),
      '/home/ubuntu/Digital print'
    ];

    for (const pDir of possibleDirs) {
      if (fs.existsSync(pDir)) {
        const direct = path.join(pDir, filename);
        if (fs.existsSync(direct)) {
          const res = await ensureJpegBuffer(direct);
          challanImageBufferCache.set(cacheKey, { buffer: res, time: Date.now() });
          return res;
        }
      }
    }
  }

  // 3. Remote Cloudflare R2 URLs
  const candidateUrls = [];
  const r2Base = 'https://pub-66cb4aaa7dca442893dd7569e70ff7bd.r2.dev';

  if (str.startsWith('http://') || str.startsWith('https://')) {
    candidateUrls.push(str);
  }

  if (dHint) {
    const cleanD = dHint.replace(/^ED-/i, '').trim();
    candidateUrls.push(`${r2Base}/designs/${encodeURIComponent(cleanD)}.jpg`);
    candidateUrls.push(`${r2Base}/designs/ED-${encodeURIComponent(cleanD)}.jpg`);
    candidateUrls.push(`${r2Base}/designs/${encodeURIComponent(dHint)}.jpg`);
  }

  if (str && !str.startsWith('http://') && !str.startsWith('https://')) {
    let rawFilename = str.split('?')[0].split('#')[0].split('/').pop() || '';
    try { rawFilename = decodeURIComponent(rawFilename); } catch (e) {}
    if (rawFilename && rawFilename.length > 3) {
      candidateUrls.push(`${r2Base}/designs/${encodeURIComponent(rawFilename)}`);
      candidateUrls.push(`${r2Base}/sample_reference/${encodeURIComponent(rawFilename)}`);
    }
  }

  if (candidateUrls.length === 0) {
    challanImageBufferCache.set(cacheKey, { buffer: null, time: Date.now() });
    return null;
  }

  const fetchOne = async (url) => {
    try {
      const resp = await axios.get(url, {
        responseType: 'arraybuffer',
        timeout: 1500,
        headers: { 'User-Agent': 'Mozilla/5.0' }
      });
      if (resp.status === 200 && resp.data && resp.data.length > 0) {
        return Buffer.from(resp.data);
      }
    } catch (e) {}
    throw new Error('Not found: ' + url);
  };

  try {
    const urlsToTry = Array.from(new Set(candidateUrls)).slice(0, 3);
    const rawBuffer = await Promise.any(urlsToTry.map(fetchOne));
    const finalBuffer = await ensureJpegBuffer(rawBuffer);
    if (finalBuffer) {
      challanImageBufferCache.set(cacheKey, { buffer: finalBuffer, time: Date.now() });
      return finalBuffer;
    }
  } catch (err) {}

  challanImageBufferCache.set(cacheKey, { buffer: null, time: Date.now() });
  return null;
}

// ── Helper: compute totals from tpDetails ──────────────────────────────────
function computeTotals(tpDetails = []) {
  let totalMtr = 0;
  let totalTp = 0;
  for (const tp of tpDetails) {
    const m = parseFloat(tp.tpMeter) || ((parseFloat(tp.freshMtr) || 0) + (parseFloat(tp.westMtr) || 0));
    if (m > 0) {
      totalMtr += m;
      totalTp += 1;
    }
  }
  return { totalMtr: parseFloat(totalMtr.toFixed(3)), totalTp };
}

// ── Helper: normalize per-TP jobNo / designNo metadata cleanly ─────────────
async function enrichTpDetailsWithJobs(details = [], headerJobNo = '') {
  const safeDetails = Array.isArray(details) ? details : [];
  const headerTokens = parseJobNoTokens(headerJobNo);
  const allTokens = [...headerTokens];
  safeDetails.forEach((tp) => {
    if (tp?.jobNo) {
      parseJobNoTokens(tp.jobNo).forEach((t) => {
        if (!allTokens.some((ex) => jobsMatch(ex, t))) allTokens.push(t);
      });
    }
  });

  if (allTokens.length === 0) return safeDetails;

  const jobLookupOr = [];
  for (const tok of allTokens) {
    const clean = stripJobPrefix(tok);
    const digits = extractJobDigits(tok);
    jobLookupOr.push({ jobNo: tok });
    if (clean) jobLookupOr.push({ jobNo: new RegExp('^' + clean.replace(/[-[\]{}()*+?.,\\^$|#\s]/g, '\\$&') + '$', 'i') });
    if (digits) jobLookupOr.push({ jobNo: new RegExp('(?:^|\\D)' + digits + '$', 'i') });
  }
  const matchedCards = jobLookupOr.length > 0
    ? await JobCard.find({ $or: jobLookupOr }).select('jobNo designNo designName').lean()
    : [];

  const findCardForToken = (tok) => matchedCards.find((jc) => jobsMatch(jc.jobNo, tok));
  const singleDefaultCard = headerTokens.length === 1 ? findCardForToken(headerTokens[0]) : null;
  const singleDefaultJobNo = singleDefaultCard ? singleDefaultCard.jobNo : (headerTokens.length === 1 ? headerTokens[0] : '');

  return safeDetails.map((tp) => {
    const copy = typeof tp?.toObject === 'function' ? tp.toObject() : { ...tp };
    const rawTpJob = String(copy.jobNo || '').trim();
    if (rawTpJob) {
      const card = findCardForToken(rawTpJob);
      if (card) {
        copy.jobNo = card.jobNo;
        if (!copy.designNo && (card.designNo || card.designName)) {
          copy.designNo = card.designNo || card.designName;
        }
      }
    } else if (singleDefaultJobNo) {
      copy.jobNo = singleDefaultJobNo;
      if (!copy.designNo && singleDefaultCard && (singleDefaultCard.designNo || singleDefaultCard.designName)) {
        copy.designNo = singleDefaultCard.designNo || singleDefaultCard.designName;
      }
    }
    return copy;
  });
}

// ── Helper: sync JobCard deliveredMtr and deliveryStatus from active FabricChallans ──
async function syncJobCardDeliveryTotals(jobNo) {
  if (!jobNo) return;
  try {
    const rawJobTokens = parseJobNoTokens(jobNo);
    const seenJobIds = new Set();

    for (const tok of rawJobTokens) {
      const cleanNo = extractJobDigits(tok);
      const jCards = await JobCard.find({
        $or: [
          { jobNo: tok },
          { jobNo: new RegExp('^' + tok.replace(/[-[\]{}()*+?.,\\^$|#\s]/g, '\\$&') + '$', 'i') },
          ...(cleanNo ? [{ jobNo: new RegExp('(?:^|\\D)' + cleanNo + '$', 'i') }] : [])
        ]
      });

      for (const jCard of jCards) {
        const idKey = String(jCard._id);
        if (seenJobIds.has(idKey)) continue;
        seenJobIds.add(idKey);

        const jClean = stripJobPrefix(jCard.jobNo);
        const jDigits = extractJobDigits(jClean);
        const escClean = jClean.replace(/[-[\]{}()*+?.,\\^$|#\s]/g, '\\$&');
        const chMatchOr = [
          { jobNo: jCard.jobNo },
          { jobNo: new RegExp('\\b' + escClean + '\\b', 'i') },
          { 'tpDetails.jobNo': jCard.jobNo },
          { 'tpDetails.jobNo': new RegExp('\\b' + escClean + '\\b', 'i') },
        ];
        if (jDigits) {
          chMatchOr.push({ jobNo: new RegExp('\\b' + jDigits + '\\b', 'i') });
          chMatchOr.push({ 'tpDetails.jobNo': new RegExp('\\b' + jDigits + '\\b', 'i') });
        }

        const challans = await FabricChallan.find({
          status: { $ne: 'CANCELLED' },
          $or: chMatchOr,
        }).lean();

        // Collect all sibling job tokens across linked multi-job challans so proportional untagged split uses true capacities
        const siblingTokens = new Set();
        challans.forEach((ch) => {
          parseJobNoTokens(ch.jobNo).forEach((t) => siblingTokens.add(t));
          (ch.tpDetails || []).forEach((tp) => {
            if (tp?.jobNo) parseJobNoTokens(tp.jobNo).forEach((t) => siblingTokens.add(t));
          });
        });

        const capacityMap = new Map();
        capacityMap.set(jCard.jobNo, getJobCardBenchmarkMtr(jCard));

        if (siblingTokens.size > 1) {
          const sibOr = [];
          for (const st of siblingTokens) {
            const sDigits = extractJobDigits(st);
            sibOr.push({ jobNo: st });
            sibOr.push({ jobNo: new RegExp('^' + stripJobPrefix(st).replace(/[-[\]{}()*+?.,\\^$|#\s]/g, '\\$&') + '$', 'i') });
            if (sDigits) sibOr.push({ jobNo: new RegExp('(?:^|\\D)' + sDigits + '$', 'i') });
          }
          if (sibOr.length > 0) {
            const sibCards = await JobCard.find({ $or: sibOr })
              .select('jobNo freshMtr fusingMtr totalMtr consumption')
              .lean();
            sibCards.forEach((sc) => {
              capacityMap.set(sc.jobNo, getJobCardBenchmarkMtr(sc));
            });
          }
        }

        let totalDeliveredMtr = 0;
        for (const ch of challans) {
          totalDeliveredMtr += computeChallanContributionForJob(ch, jCard.jobNo, capacityMap);
        }
        jCard.deliveredMtr = Math.round(totalDeliveredMtr * 100) / 100;

        const benchmarkMtr = getJobCardBenchmarkMtr(jCard);

        if (benchmarkMtr > 0 && totalDeliveredMtr >= (benchmarkMtr - 1.0)) {
          jCard.deliveryStatus = 'Delivery Done';
        } else if (totalDeliveredMtr > 0) {
          jCard.deliveryStatus = 'Partial Complete';
        } else {
          jCard.deliveryStatus = 'Delivery Pending';
        }

        // Update overall Job Card status
        const isQaPassed = (
          jCard.qaStatus === 'Passed' ||
          jCard.qaStatus === 'QA_PASSED' ||
          jCard.qcStatus === 'Passed'
        );

        if (
          jCard.printStatus === 'Printing Done' &&
          jCard.fusingStatus === 'Fusing Done' &&
          jCard.deliveryStatus === 'Delivery Done'
        ) {
          if (isQaPassed) {
            jCard.status = 'Done';
          } else {
            jCard.status = 'Pending QA'; // Never skip QA stage
          }
        } else if (
          jCard.printStatus === 'Printing Done' ||
          jCard.printStatus === 'Printing In Progress' ||
          jCard.fusingStatus === 'Fusing Done' ||
          jCard.fusingStatus === 'Fusing In Progress' ||
          jCard.deliveryStatus === 'Delivery Done' ||
          jCard.deliveryStatus === 'Partial Complete'
        ) {
          jCard.status = 'In Progress';
        }

        await jCard.save();
      }
    }
  } catch (err) {
    console.warn('Warning: Failed to sync JobCard delivery totals:', err.message);
  }
}

// ── GET /fabric-challan/next-no ────────────────────────────────────────────
const getNextChallanNo = async (req, res) => {
  try {
    const CHALLAN_START_NO = 621;
    const last = await FabricChallan.findOne({}, 'challanNo').sort({ challanNo: -1 });
    const next = last && last.challanNo
      ? Math.max(last.challanNo + 1, CHALLAN_START_NO)
      : CHALLAN_START_NO;
    res.json({ success: true, nextNo: next });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
};

// ── GET /fabric-challan/lot-info/:lotNo ───────────────────────────────────
// Returns inward transaction details for a given lot number
const getLotInfo = async (req, res) => {
  try {
    const lotNo = parseInt(req.params.lotNo);
    if (isNaN(lotNo)) {
      return res.status(400).json({ success: false, error: 'Invalid lot number' });
    }
    const tx = await FabricTransaction.findOne({ type: 'INWARD', lotNo });
    if (!tx) {
      return res.status(404).json({ success: false, error: 'Lot not found' });
    }
    res.json({
      success: true,
      data: {
        lotNo: tx.lotNo,
        vendorChallanNo: tx.challanNo || '',
        challanNo: tx.challanNo || '',
        fabricName: tx.fabricQuality || '',
        fabricQuality: tx.fabricQuality || '',
        shortagePct: tx.shortagePct != null ? tx.shortagePct : null,
        panna: tx.panna || '',
        vendorName: tx.vendorName || '',
        qty: tx.qty || 0,
        totalMtr: tx.qty || 0,
        date: tx.date ? new Date(tx.date).toISOString().split('T')[0] : '',
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
};

// ── Helper: compute raw meters from fresh meters + shortage (% or mtr) ──────
function computeRawMeters(totalMtr, shortagePct, shortageMtr, shortageMode) {
  const mtr = parseFloat(totalMtr) || 0;
  if (shortageMode === 'mtr' || (shortageMtr != null && parseFloat(shortageMtr) > 0 && (shortagePct == null || shortagePct === ''))) {
    const sMtr = parseFloat(shortageMtr) || 0;
    return parseFloat((mtr + sMtr).toFixed(3));
  }
  const pct = parseFloat(shortagePct) || 0;
  return parseFloat((mtr * (1 + pct / 100)).toFixed(3));
}

// ── Helper: safely extract first lot number from a lot string ──────────────
function parseLotNo(lotStr) {
  if (!lotStr) return undefined;
  const match = String(lotStr).match(/\d+/);
  if (match) {
    const val = parseInt(match[0], 10);
    return isNaN(val) ? undefined : val;
  }
  return undefined;
}

// ── Helper: compute total fusing fresh & wastage across linked job card(s) ──
async function getLinkedJobFusingMetrics(jobNoStr) {
  if (!jobNoStr) return { totalFresh: 0, totalWaste: 0 };
  const rawJobTokens = parseJobNoTokens(jobNoStr);

  let totalFresh = 0;
  let totalWaste = 0;
  const seenIds = new Set();

  for (const tok of rawJobTokens) {
    const cleanNo = extractJobDigits(tok);
    const jCard = await JobCard.findOne({
      $or: [
        { jobNo: tok },
        { jobNo: new RegExp('^' + tok.replace(/[-[\]{}()*+?.,\\^$|#\s]/g, '\\$&') + '$', 'i') },
        ...(cleanNo ? [{ jobNo: new RegExp('(?:^|\\D)' + cleanNo + '$', 'i') }] : [])
      ]
    }).lean();

    if (jCard && !seenIds.has(String(jCard._id))) {
      seenIds.add(String(jCard._id));
      const fresh = parseFloat(jCard.freshMtr || 0);
      const waste = parseFloat(
        jCard.totalWastageMtr ||
        jCard.fabricWastageMtr ||
        ((parseFloat(jCard.fabricFaultMtr) || 0) +
         (parseFloat(jCard.fusingFaultMtr) || 0) +
         (parseFloat(jCard.printFaultMtr) || 0) +
         (parseFloat(jCard.genuineFaultMtr) || 0)) ||
        0
      );
      const fused = parseFloat(jCard.fusingMtr || 0);
      const effFresh = fresh > 0 ? fresh : (fused > 0 && waste === 0 ? fused : 0);
      totalFresh += effFresh;
      totalWaste += waste;
    }
  }

  return { totalFresh, totalWaste };
}

// ── Helper: Automated Lot Allocation Program Logic ─────────────────────────
// Automatically allocates lot numbers across TP details sequentially:
// First lot is consumed until stock becomes EXACTLY ZERO (accounting for shortage),
// then the second lot, then the third lot.
async function allocateLotsForChallan(
  fabricName,
  panna,
  rawLotNoStr,
  tpDetails,
  defaultShortagePct = 0,
  excludeChallanNo = null,
  proportionalWaste = 0,
  totalMtr = 0
) {
  const details = Array.isArray(tpDetails) ? tpDetails : [];
  if (details.length === 0) {
    return {
      sanitizedDetails: details,
      finalLotNoStr: rawLotNoStr || '',
      lotGroups: {}
    };
  }

  // Parse specified lot numbers in exact order: e.g. "252, 280, 291" -> ["252", "280", "291"]
  const specifiedLots = (rawLotNoStr || '')
    .split(',')
    .map(s => s.trim())
    .filter(Boolean);

  // Fetch available INWARD lot stocks for this fabric
  let availableLots = [];
  try {
    const matchFilter = { lotNo: { $ne: null } };
    if (excludeChallanNo) {
      matchFilter.challanNo = { $ne: excludeChallanNo };
    }
    if (specifiedLots.length > 0) {
      const lotNums = specifiedLots.map(s => parseInt(s, 10)).filter(n => !isNaN(n));
      if (lotNums.length > 0) {
        matchFilter.lotNo = { $in: lotNums };
      }
    } else if (fabricName && fabricName.trim()) {
      const cleanFabric = fabricName.trim();
      matchFilter.fabricQuality = new RegExp(`^${cleanFabric.replace(/[-[\]{}()*+?.,\\^$|#\s]/g, '\\$&')}$`, 'i');
      if (panna && panna.trim()) {
        const cleanPanna = panna.trim().replace(/['"]/g, '');
        matchFilter.panna = new RegExp(`^${cleanPanna}["']?$`, 'i');
      }
    }
    
    const pipeline = [
      { $match: matchFilter },
      {
        $group: {
          _id: '$lotNo',
          totalInward: { $sum: { $cond: [{ $eq: ['$type', 'INWARD'] }, '$qty', 0] } },
          totalOutward: { $sum: { $cond: [{ $eq: ['$type', 'OUTWARD'] }, '$qty', 0] } }
        }
      },
      {
        $project: {
          lotNo: '$_id',
          currentStock: { $subtract: ['$totalInward', '$totalOutward'] },
          _id: 0
        }
      },
      { $match: { currentStock: { $gt: 0 } } },
      { $sort: { lotNo: 1 } }
    ];

    availableLots = await FabricTransaction.aggregate(pipeline);
  } catch (e) {
    console.warn('Failed to query inward lot stock:', e.message);
  }

  const wasteRatio = (totalMtr > 0 && proportionalWaste > 0) ? (proportionalWaste / totalMtr) : 0;
  const lotStockMap = [];

  if (specifiedLots.length > 0) {
    for (const fLot of specifiedLots) {
      const lotNum = parseInt(fLot, 10);
      let remRaw = Infinity;
      let lotShortage = parseFloat(defaultShortagePct) || 0;

      if (!isNaN(lotNum)) {
        const match = availableLots.find(l => String(l.lotNo) === fLot);
        remRaw = match ? Math.max(0, match.currentStock) : 0;

        // Fetch inward transaction for exact shortage %
        const inwardTx = await FabricTransaction.findOne({ type: 'INWARD', lotNo: lotNum }).lean();
        if (inwardTx && inwardTx.shortagePct != null) {
          lotShortage = parseFloat(inwardTx.shortagePct) || 0;
        }
      }

      // Compute fresh meters available from raw stock taking into account fusing wastage ratio
      const effDivider = (1 + wasteRatio) * (1 + lotShortage / 100);
      const remFresh = remRaw === Infinity ? Infinity : (remRaw / (effDivider > 0 ? effDivider : 1));
      lotStockMap.push({
        lotNo: fLot,
        remRaw,
        remFresh,
        shortagePct: lotShortage
      });
    }
  } else {
    // Fall back to available FIFO lots from database
    for (const aLot of availableLots) {
      const lotNum = parseInt(aLot.lotNo, 10);
      let lotShortage = parseFloat(defaultShortagePct) || 0;
      if (!isNaN(lotNum)) {
        const inwardTx = await FabricTransaction.findOne({ type: 'INWARD', lotNo: lotNum }).lean();
        if (inwardTx && inwardTx.shortagePct != null) {
          lotShortage = parseFloat(inwardTx.shortagePct) || 0;
        }
      }
      const remRaw = Math.max(0, aLot.currentStock);
      const effDivider = (1 + wasteRatio) * (1 + lotShortage / 100);
      const remFresh = remRaw / (effDivider > 0 ? effDivider : 1);
      lotStockMap.push({
        lotNo: String(aLot.lotNo),
        remRaw,
        remFresh,
        shortagePct: lotShortage
      });
    }
  }

  const sanitizedDetails = [];
  const usedLotsSet = new Set();
  const lotGroups = {};

  // If the operator explicitly assigned lots on rows, deduct their meters from lotStockMap first
  for (const tp of details) {
    const m = parseFloat(tp.tpMeter) || 0;
    if (m > 0 && tp.lotNo && String(tp.lotNo).trim() !== '') {
      const parsed = parseLotNo(tp.lotNo);
      const lotKey = parsed ? String(parsed) : String(tp.lotNo).trim();
      const stockEntry = lotStockMap.find(l => String(l.lotNo) === lotKey);
      if (stockEntry && stockEntry.remFresh !== Infinity) {
        stockEntry.remFresh = Math.max(0, stockEntry.remFresh - m);
      }
    }
  }

  if (lotStockMap.length > 0) {
    let lotIdx = 0;

    for (const tp of details) {
      const m = parseFloat(tp.tpMeter) || 0;
      if (m <= 0) {
        sanitizedDetails.push({ ...tp, lotNo: '' });
        continue;
      }

      // If this roll ALREADY has an explicit lot chosen by the user, PRESERVE IT!
      if (tp.lotNo && String(tp.lotNo).trim() !== '') {
        const rawLot = String(tp.lotNo).trim();
        const subLots = rawLot.split(',').map(s => s.trim()).filter(Boolean);
        if (subLots.length > 1) {
          const splitMtr = m / subLots.length;
          subLots.forEach(sLot => {
            const parsed = parseLotNo(sLot);
            const lotStr = parsed ? String(parsed) : sLot;
            usedLotsSet.add(lotStr);
            lotGroups[lotStr] = (lotGroups[lotStr] || 0) + splitMtr;
          });
        } else {
          const parsed = parseLotNo(rawLot);
          const lotStr = parsed ? String(parsed) : rawLot;
          usedLotsSet.add(lotStr);
          lotGroups[lotStr] = (lotGroups[lotStr] || 0) + m;
        }
        sanitizedDetails.push({
          ...tp,
          lotNo: rawLot
        });
        continue;
      }

      // Otherwise, auto-allocate from remaining available stock in lotStockMap FIFO
      let needed = m;
      let assignedLots = [];

      while (needed > 0 && lotIdx < lotStockMap.length) {
        const curLot = lotStockMap[lotIdx];

        // Advance to next lot if current lot is zeroed out
        if (curLot.remFresh <= 0.001) {
          lotIdx++;
          continue;
        }

        const take = curLot.remFresh === Infinity ? needed : Math.min(needed, curLot.remFresh);
        if (curLot.remFresh !== Infinity) {
          curLot.remFresh -= take;
        }
        needed -= take;

        const lotStr = curLot.lotNo;
        if (!assignedLots.includes(lotStr)) assignedLots.push(lotStr);
        usedLotsSet.add(lotStr);

        lotGroups[lotStr] = (lotGroups[lotStr] || 0) + take;

        // If lot is exhausted, move to next lot for subsequent rows/meters
        if (curLot.remFresh <= 0.001) {
          lotIdx++;
        }
      }

      if (needed > 0) {
        // Exceeded available stock -> assign remaining to the last specified lot
        const lastLot = lotStockMap.length > 0 ? lotStockMap[lotStockMap.length - 1].lotNo : (specifiedLots[0] || '1');
        if (!assignedLots.includes(lastLot)) assignedLots.push(lastLot);
        usedLotsSet.add(lastLot);
        lotGroups[lastLot] = (lotGroups[lastLot] || 0) + needed;
      }

      sanitizedDetails.push({
        ...tp,
        lotNo: assignedLots.join(', ')
      });
    }
  } else {
    // No inward lot records found -> preserve row lot if present or fall back to specifiedLots[0]
    const defaultLot = specifiedLots[0] || '1';
    details.forEach((tp) => {
      const m = parseFloat(tp.tpMeter) || 0;
      if (m <= 0) {
        sanitizedDetails.push({ ...tp, lotNo: '' });
        return;
      }
      const rawLot = tp.lotNo && String(tp.lotNo).trim() !== '' ? String(tp.lotNo).trim() : defaultLot;
      const parsed = parseLotNo(rawLot);
      const lotStr = parsed ? String(parsed) : rawLot;
      usedLotsSet.add(lotStr);
      lotGroups[lotStr] = (lotGroups[lotStr] || 0) + m;
      sanitizedDetails.push({ ...tp, lotNo: lotStr });
    });
  }

  const finalLotNoStr = Array.from(usedLotsSet).join(', ') || rawLotNoStr || '';

  // Enforce sequential tpNo starting from 1 (1..N) across all active rolls
  const resequencedDetails = sanitizedDetails.map((tp, idx) => ({
    ...tp,
    tpNo: idx + 1
  }));

  return {
    sanitizedDetails: resequencedDetails,
    finalLotNoStr,
    lotGroups
  };
}

// ── Helper: Validate that each lot has sufficient available stock for this challan ──
// Checks that required raw meters (dispatched + proportional fusing waste + shortage)
// does not exceed the lot's available balance (totalInward - totalOutward).
// Prevents lot inventory from dropping into negative values.
async function validateLotStockSufficiency({
  lotGroups,
  totalMtr,
  challanProportionalWaste = 0,
  shortagePct = null,
  shortageMtr = null,
  shortageMode = 'pct',
  excludeChallanNo = null,
}) {
  if (!lotGroups || Object.keys(lotGroups).length === 0 || totalMtr <= 0) {
    return { valid: true };
  }

  for (const [lot, groupMtr] of Object.entries(lotGroups)) {
    const lotNum = parseLotNo(lot);
    if (!lotNum) {
      continue;
    }

    let lotShortage = shortagePct != null ? shortagePct : 0;
    const lotWasteShare = totalMtr > 0
      ? parseFloat(((groupMtr / totalMtr) * challanProportionalWaste).toFixed(3))
      : 0;
    const lotFinishedMtr = parseFloat((groupMtr + lotWasteShare).toFixed(3));

    let rawMtr = computeRawMeters(lotFinishedMtr, lotShortage, shortageMtr, shortageMode);

    // Query inward and outward transactions for this lot
    const inwardTxs = await FabricTransaction.find({ type: 'INWARD', lotNo: lotNum }).lean();
    const outwardQuery = { type: 'OUTWARD', lotNo: lotNum };
    if (excludeChallanNo) {
      outwardQuery.challanNo = { $ne: excludeChallanNo };
    }
    const outwardTxs = await FabricTransaction.find(outwardQuery).lean();

    const totalIn = inwardTxs.reduce((s, t) => s + (t.qty || 0), 0);
    const totalOut = outwardTxs.reduce((s, t) => s + (t.qty || 0), 0);
    const availRaw = Math.max(0, totalIn - totalOut);

    if (inwardTxs.length > 0 && inwardTxs[0].shortagePct != null && !isNaN(parseFloat(inwardTxs[0].shortagePct))) {
      lotShortage = parseFloat(inwardTxs[0].shortagePct) || 0;
      rawMtr = computeRawMeters(lotFinishedMtr, lotShortage, shortageMtr, shortageMode);
    }

    // Exact zeroing tolerance: if availRaw is positive and within 2.0m, it safely clamps to zero out perfectly
    const isExactZeroing = (availRaw > 0 && Math.abs(rawMtr - availRaw) <= 2.0);

    if (!isExactZeroing && rawMtr > (availRaw + 0.05)) {
      const deficit = Math.round((rawMtr - availRaw) * 100) / 100;
      const wasteStr = lotWasteShare > 0 ? ` + Westage: ${lotWasteShare.toFixed(2)}m` : '';
      const shortageStr = (rawMtr - lotFinishedMtr) > 0 ? ` + Shortage: ${(rawMtr - lotFinishedMtr).toFixed(2)}m` : '';

      return {
        valid: false,
        lotNo: lotNum,
        availableStock: availRaw,
        requiredStock: rawMtr,
        deficit,
        error: `❌ Cannot create Delivery Challan: Fabric required exceeds available stock in Lot #${lotNum}! Available stock in lot: ${availRaw.toFixed(2)}m raw, but required: ${rawMtr.toFixed(2)}m raw (Dispatched: ${groupMtr.toFixed(2)}m${wasteStr}${shortageStr}). Deficit: ${deficit.toFixed(2)}m. Please select an additional lot or adjust meter quantity so Lot #${lotNum} balance does not go into negative.`
      };
    }
  }

  return { valid: true };
}

// ── Helper: normalize fabric and panna widths ─────────────────────────────
const normalizeFabric = (val, pannaVal = '') => {
  if (!val) return '';
  let str = String(val).trim().toUpperCase();

  let extractedPanna = '';
  const pannaMatches = str.match(/(?:\s+(\d+))+\s*$/);
  if (pannaMatches) {
    const digits = pannaMatches[0].trim().split(/\s+/);
    extractedPanna = digits[digits.length - 1];
    str = str.replace(/(?:\s+(\d+))+\s*$/, '').trim();
  }

  let base = str;
  if (base === 'LINEN' || base === 'KOINUR LINEN' || base === 'KOHINUR LINEN' || base === 'KOHINOOR LINEN' || base.includes('KOINUR') || base.includes('KOHINOOR') || base.includes('KOHINUR')) {
    base = 'KOHINOOR LINEN';
  } else if (base === 'REYON' || base === 'RAYON' || base === 'POLY REYON' || base === 'POLY RAYON' || base.includes('REYON') || base.includes('RAYON')) {
    if (base.includes('30 SPN')) {
      base = 'POLY REYON 30 SPN';
    } else {
      base = 'POLY REYON';
    }
  } else if (base === 'CREPE' || base === 'CRAPE' || base === 'FRANCH CREPE' || base === 'FRENCH CREP' || base.includes('CREPE') || base.includes('CRAPE') || base.includes('CREP')) {
    base = 'FRENCH CREPE';
  } else if (base === 'CAMRIK' || base === 'CEMBRIC' || base === 'CEMBRIK' || base === 'CAMBRIK' || base.includes('CAMRIK') || base.includes('CEMBRIK')) {
    base = 'CAMBRIC';
  } else if (base === 'MAL' || base === 'POLY MAL' || base === 'POLYMALL' || base === 'POLY MLL' || base === 'POLLY MAL') {
    base = 'POLLY MAL';
  }

  let finalPanna = extractedPanna || (pannaVal ? String(pannaVal).trim().replace(/['"]/g, '') : '');
  if (finalPanna === '38' || finalPanna === '46' || finalPanna === '56') finalPanna = '58';
  if (!finalPanna || finalPanna.toUpperCase() === 'UNKNOWN' || isNaN(parseInt(finalPanna, 10))) {
    if (base.includes('ARMANI')) finalPanna = '44';
    else finalPanna = '58';
  }

  return `${base} ${finalPanna}`;
};

const normalizePanna = (val, fabricName = '') => {
  let clean = val ? String(val).trim().replace(/['"]/g, '') : '';
  if (clean === '46' || clean === '56') return '58';
  if (!clean || clean.toUpperCase() === 'UNKNOWN') {
    const fabUpper = String(fabricName || '').trim().toUpperCase();
    if (fabUpper.includes('ARMANI')) {
      return '44';
    }
    return '58';
  }
  return clean;
};

// ── POST /fabric-challan ───────────────────────────────────────────────────
const createChallan = async (req, res) => {
  try {
    const {
      date, partyName,
      lotNo, vendorChallanNo, deliveryBy, fabricName, shortagePct, shortageMtr, shortageMode,
      jobNo, designNo, colour, panna,
      tpDetails, pcs,
      notes, createdBy,
      billTo, shipTo,
    } = req.body;

    const normFabric = normalizeFabric(fabricName || '');
    const normP = normalizePanna(panna || '', normFabric);
    const rawDetails = Array.isArray(tpDetails) ? tpDetails : [];
    const details = await enrichTpDetailsWithJobs(rawDetails, jobNo || '');

    const initialTotals = computeTotals(details);
    const effectiveTotalMtrPre = initialTotals.totalMtr > 0 ? initialTotals.totalMtr : (parseFloat(req.body.totalMtr) || parseFloat(req.body.pcs) || 0);

    // Deduplication window against rapid burst-clicks (BUG-053)
    if (partyName && effectiveTotalMtrPre > 0) {
      const recentChallan = await FabricChallan.findOne({
        partyName: String(partyName).trim(),
        fabricName: normFabric,
        jobNo: jobNo ? String(jobNo).trim() : { $in: [null, ''] },
        totalMtr: effectiveTotalMtrPre,
        createdAt: { $gte: new Date(Date.now() - 3000) }
      }).lean();
      if (recentChallan) {
        return res.status(200).json({
          success: true,
          data: recentChallan,
          message: 'Deduplicated: Identical fabric challan generated moments ago.'
        });
      }
    }

    const sMode = shortageMode === 'mtr' ? 'mtr' : 'pct';
    let parsedPct = shortagePct !== '' && shortagePct != null ? parseFloat(shortagePct) : null;
    let parsedMtr = shortageMtr !== '' && shortageMtr != null ? parseFloat(shortageMtr) : null;

    if (sMode === 'mtr' && parsedMtr != null && effectiveTotalMtrPre > 0) {
      parsedPct = parseFloat(((parsedMtr / effectiveTotalMtrPre) * 100).toFixed(2));
    } else if (sMode === 'pct' && parsedPct != null && effectiveTotalMtrPre > 0) {
      parsedMtr = parseFloat(((effectiveTotalMtrPre * parsedPct) / 100).toFixed(2));
    }

    // Calculate proportional fusing wastage for this challan (e.g. 50m of 100m fresh takes 50% of west mtr)
    let challanProportionalWaste = 0;
    if (jobNo && effectiveTotalMtrPre > 0) {
      try {
        const { totalFresh, totalWaste } = await getLinkedJobFusingMetrics(jobNo);
        if (totalWaste > 0) {
          const baseFresh = totalFresh > 0 ? totalFresh : effectiveTotalMtrPre;
          const ratio = Math.min(1.0, effectiveTotalMtrPre / baseFresh);
          challanProportionalWaste = parseFloat((ratio * totalWaste).toFixed(3));
        }
      } catch (wErr) {
        console.warn('Failed to calculate proportional fusing wastage for challan:', wErr.message);
      }
    }

    // Program-side automated lot allocation (preserving user-specified TP lots)
    const { sanitizedDetails, finalLotNoStr, lotGroups } = await allocateLotsForChallan(
      normFabric,
      normP,
      lotNo ? String(lotNo) : '',
      details,
      parsedPct != null ? parsedPct : 0,
      null,
      challanProportionalWaste,
      effectiveTotalMtrPre
    );

    const { totalMtr, totalTp } = computeTotals(sanitizedDetails);
    const effectiveTotalMtr = totalMtr > 0 ? totalMtr : effectiveTotalMtrPre;

    // If details array was empty but effectiveTotalMtr > 0 and a lot is specified, register lot group
    if (Object.keys(lotGroups).length === 0 && effectiveTotalMtr > 0 && (lotNo || finalLotNoStr)) {
      const primaryLot = String(lotNo || finalLotNoStr).split(',')[0].trim();
      if (primaryLot) {
        lotGroups[primaryLot] = effectiveTotalMtr;
      }
    }

    // ── Workflow Pipeline & Admin Roles ──
    const userRole = String(req.user?.role || req.headers['x-user-role'] || '').toLowerCase();
    const isUserAdmin = userRole === 'admin' || Boolean(req.user?.isAdmin) || Boolean(req.user?.isMainAdmin);
    const isApprovalReplay = req.headers['x-approval-execution'] === 'true' || req.headers['x-operator-override'] === 'true' || req.headers['x-is-admin'] === 'true' || req.headers['x-admin-override'] === 'true';
    const hasAdminOverride = (isUserAdmin && req.body.adminOverride === true) || isApprovalReplay || req.body.allowNegativeStock === true;

    // ── Stock Sufficiency Validation: Selected lot(s) must have enough fabric with wastage & shortage ──
    const stockCheck = await validateLotStockSufficiency({
      lotGroups,
      totalMtr: effectiveTotalMtr,
      challanProportionalWaste,
      shortagePct: parsedPct,
      shortageMtr: parsedMtr,
      shortageMode: sMode,
    });

    if (!stockCheck.valid && !hasAdminOverride) {
      return res.status(400).json({
        success: false,
        error: stockCheck.error,
        canAdminOverride: isUserAdmin,
        lotNo: stockCheck.lotNo,
        availableStock: stockCheck.availableStock,
        requiredStock: stockCheck.requiredStock,
        deficit: stockCheck.deficit
      });
    }

    // Support non-admin submission to Admin Approval Queue if requested
    if (req.body.submitForApproval === true && !isUserAdmin) {
      const { ChangeApprovalRequest } = require('../db/models');
      const approval = await ChangeApprovalRequest.create({
        module: 'FabricChallan',
        action: 'CREATE',
        targetIdentifier: `Delivery Challan for Job #${jobNo || 'N/A'} (${totalMtr.toFixed(1)}m)`,
        targetEndpoint: '/v1/fabric-challan',
        httpMethod: 'POST',
        requestBody: { ...req.body, adminOverride: true, submitForApproval: false },
        beforeData: null,
        afterData: req.body,
        diffSummary: [
          { field: 'jobNo', before: null, after: jobNo },
          { field: 'partyName', before: null, after: partyName },
          { field: 'totalMtr', before: null, after: totalMtr },
          { field: 'fabricName', before: null, after: fabricName },
        ],
        requestedBy: {
          userId: String(req.user?._id || req.user?.id || 'staff'),
          name: req.user?.fullName || req.user?.name || req.user?.username || 'Staff User',
          email: req.user?.email || '',
          role: req.user?.role || 'user',
          department: 'Dispatch / Delivery',
        },
        status: 'PENDING',
        adminNotes: `Staff requested creation of Delivery Challan for Job #${jobNo || 'N/A'} with ${totalMtr.toFixed(1)}m.`,
      });

      try {
        const io = global.io || (req.app && req.app.get('io'));
        if (io) {
          io.emit('new-approval-request', {
            id: approval._id,
            module: approval.module,
            action: approval.action,
            targetIdentifier: approval.targetIdentifier,
            requestedBy: approval.requestedBy,
            createdAt: approval.createdAt,
          });
        }
      } catch (sErr) {}

      return res.status(202).json({
        success: true,
        requiresApproval: true,
        approvalId: approval._id,
        message: `Delivery Challan request for Job #${jobNo} (${totalMtr.toFixed(1)}m) submitted to Admin Review & Approvals Queue.`,
      });
    }

    if (jobNo && !hasAdminOverride) {
      const rawJobTokens = parseJobNoTokens(jobNo);
      const matchedJobs = [];
      const seenMatchIds = new Set();
      for (const tok of rawJobTokens) {
        const cleanNo = extractJobDigits(tok);
        const jCard = await JobCard.findOne({
          $or: [
            { jobNo: tok },
            { jobNo: new RegExp('^' + tok.replace(/[-[\]{}()*+?.,\\^$|#\s]/g, '\\$&') + '$', 'i') },
            ...(cleanNo ? [{ jobNo: new RegExp('(?:^|\\D)' + cleanNo + '$', 'i') }] : [])
          ]
        });
        if (jCard && !seenMatchIds.has(String(jCard._id))) {
          seenMatchIds.add(String(jCard._id));
          matchedJobs.push(jCard);
        }
      }

      if (matchedJobs.length > 0) {
        // 1. Stage checks per job: Every job in the combined challan must have completed printing and fusing
        for (const jCard of matchedJobs) {
          const pStatus = (jCard.printStatus || '').toLowerCase();
          const pMtr = parseFloat(jCard.printMtr || 0);
          const isPrintDone = pStatus.includes('done') || pMtr > 0;
          if (!isPrintDone) {
            return res.status(400).json({
              success: false,
              error: `Workflow Validation: Job Card #${jCard.jobNo} has not completed Printing yet (Status: ${jCard.printStatus || 'Printing Pending'}). It must pass the Printing stage before a Delivery Challan can be created.`,
              stageError: 'PRINTING_INCOMPLETE',
              canAdminOverride: isUserAdmin,
              jobNo: jCard.jobNo
            });
          }

          const freshMtr = parseFloat(jCard.freshMtr || 0);
          if (freshMtr <= 0) {
            return res.status(400).json({
              success: false,
              error: `Workflow Validation: Job Card #${jCard.jobNo} has 0m fresh fused fabric available. Goods must be fused before creating a Delivery Challan.`,
              stageError: 'FUSING_INCOMPLETE',
              canAdminOverride: isUserAdmin,
              availableFreshMtr: 0,
              freshMtr: 0,
              deliveredMtr: parseFloat(jCard.deliveredMtr || 0),
              jobNo: jCard.jobNo
            });
          }
        }

        // 2. Sum available fresh fused fabric across all matched jobs combined
        const totalFreshMtr = matchedJobs.reduce((sum, j) => sum + parseFloat(j.freshMtr || 0), 0);
        const totalDeliveredMtr = matchedJobs.reduce((sum, j) => sum + parseFloat(j.deliveredMtr || 0), 0);
        const availableFreshMtr = Math.max(0, totalFreshMtr - totalDeliveredMtr);

        if (totalFreshMtr > 0 && totalMtr > (availableFreshMtr + 2.0)) {
          const isMulti = matchedJobs.length > 1;
          const jobLabel = isMulti ? `Combined Jobs (${matchedJobs.map(j => j.jobNo).join(', ')})` : `Job #${matchedJobs[0].jobNo}`;
          return res.status(400).json({
            success: false,
            error: `Workflow Validation: Requested Challan quantity (${totalMtr.toFixed(1)}m) exceeds available fresh fused fabric (${availableFreshMtr.toFixed(1)}m available: ${totalFreshMtr.toFixed(1)}m fresh fused - ${totalDeliveredMtr.toFixed(1)}m already delivered) for ${jobLabel}.`,
            stageError: 'EXCEEDS_FRESH_MTR',
            canAdminOverride: isUserAdmin,
            availableFreshMtr,
            freshMtr: totalFreshMtr,
            deliveredMtr: totalDeliveredMtr,
            jobNo: matchedJobs.map(j => j.jobNo).join(', ')
          });
        }

        // 3. Combined target overrun check across all matched jobs
        const totalTargetMtr = matchedJobs.reduce((sum, j) => sum + (parseFloat(String(j.totalMtr || j.consumption || 0).replace(/[^\d.]/g, '')) || 0), 0);
        if (totalTargetMtr > 0) {
          const projectedTotal = totalDeliveredMtr + totalMtr;
          const maxAllowable = totalTargetMtr * 1.15;
          if (projectedTotal > maxAllowable && !req.body.allowOverrun && !hasAdminOverride) {
            const isMulti = matchedJobs.length > 1;
            const jobLabel = isMulti ? `Combined Jobs (${matchedJobs.map(j => j.jobNo).join(', ')})` : `Job #${matchedJobs[0].jobNo}`;
            return res.status(400).json({
              success: false,
              error: `Job Card Overrun Alert: ${jobLabel} target is ${totalTargetMtr}m (max allowed with 15% buffer: ${maxAllowable.toFixed(1)}m). Projected delivery reaches ${projectedTotal.toFixed(1)}m (${totalDeliveredMtr.toFixed(1)}m previous + ${totalMtr.toFixed(1)}m this challan). Overrun exceeds limit. Manager approval (allowOverrun) required.`,
              stageError: 'JOB_CARD_OVERRUN',
              targetMtr: totalTargetMtr,
              projectedTotal,
              maxAllowable,
              canAdminOverride: isUserAdmin,
              jobNo: matchedJobs.map(j => j.jobNo).join(', ')
            });
          }
        }
      }
    }

    const challan = new FabricChallan({
      date: date ? new Date(date) : new Date(),
      partyName: partyName || '',
      lotNo: finalLotNoStr,
      vendorChallanNo: vendorChallanNo || '',
      deliveryBy: deliveryBy || '',
      fabricName: normFabric,
      shortagePct: parsedPct,
      shortageMtr: parsedMtr,
      shortageMode: sMode,
      jobNo: jobNo || '',
      designNo: designNo || '',
      colour: colour || '',
      panna: normP,
      tpDetails: sanitizedDetails,
      totalMtr: effectiveTotalMtr,
      totalTp: totalTp > 0 ? totalTp : (sanitizedDetails.length > 0 ? sanitizedDetails.length : (parseInt(pcs) || 1)),
      pcs: pcs !== '' && pcs != null ? parseInt(pcs) : 0,
      billTo: billTo || '',
      shipTo: shipTo || '',
      notes: notes || '',
      createdBy: createdBy || req.user?.fullName || req.user?.name || req.user?.username || '',
    });

    await challan.save();

    // Publish Authority Activity Event
    try {
      const { publishActivity } = require('../utils/activityEvent');
      const uName = req.user?.name || createdBy || 'Staff User';
      const uId = req.user?._id || req.body.userId;
      publishActivity({
        actorId: uId,
        actorName: uName,
        action: 'CREATE',
        module: 'Fabric Delivery',
        recordRef: String(challan.challanNo || 'N/A'),
        recordId: challan._id,
        permissionScope: 'jobcards_fabric',
        department: 'Fabric',
        description: `🚚 **New Fabric Delivery Challan #EDP-${challan.challanNo}** created for Party: **"${partyName || 'Customer'}"** | Fabric: **${normFabric}** | Qty: **${totalMtr}m** (${totalTp} T.P.) | Lot: **${finalLotNoStr || 'N/A'}** by **${uName}**.`
      }).catch(e => console.warn('publishActivity fabric challan failed:', e.message));
    } catch (e) {
      console.warn('Failed to publish activity for fabric challan:', e.message);
    }

    // ── Auto-create OUTWARD fabric transactions (lot-wise) ──────────────
    if (fabricName && totalMtr > 0 && Object.keys(lotGroups).length > 0) {
      try {
        if (challan.challanNo) {
          await FabricTransaction.deleteMany({
            type: 'OUTWARD',
            challanNo: 'EDP-' + challan.challanNo
          });
        }

        // Calculate proportional fusing wastage for this challan (e.g. 50m of 100m fresh takes 50% of west mtr)
        let challanProportionalWaste = 0;
        if (jobNo && totalMtr > 0) {
          try {
            const { totalFresh, totalWaste } = await getLinkedJobFusingMetrics(jobNo);
            if (totalWaste > 0) {
              const baseFresh = totalFresh > 0 ? totalFresh : totalMtr;
              const ratio = Math.min(1.0, totalMtr / baseFresh);
              challanProportionalWaste = parseFloat((ratio * totalWaste).toFixed(3));
            }
          } catch (wErr) {
            console.warn('Failed to calculate proportional fusing wastage for challan:', wErr.message);
          }
        }

        const createdTxIds = [];
        for (const [lot, groupMtr] of Object.entries(lotGroups)) {
          const lotNum = parseLotNo(lot);
          let lotShortage = challan.shortagePct != null ? challan.shortagePct : 0;

          // Proportional share of wastage for this lot
          const lotWasteShare = totalMtr > 0
            ? parseFloat(((groupMtr / totalMtr) * challanProportionalWaste).toFixed(3))
            : 0;
          const lotFinishedMtr = parseFloat((groupMtr + lotWasteShare).toFixed(3));

          let rawMtr = computeRawMeters(lotFinishedMtr, lotShortage, challan.shortageMtr, challan.shortageMode);

          if (lotNum) {
            const inwardTxs = await FabricTransaction.find({ type: 'INWARD', lotNo: lotNum }).lean();
            const outwardTxs = await FabricTransaction.find({ type: 'OUTWARD', lotNo: lotNum }).lean();
            
            const totalIn = inwardTxs.reduce((s, t) => s + (t.qty || 0), 0);
            const totalOut = outwardTxs.reduce((s, t) => s + (t.qty || 0), 0);
            const availRaw = Math.max(0, totalIn - totalOut);

            if (inwardTxs.length > 0 && inwardTxs[0].shortagePct != null && !isNaN(parseFloat(inwardTxs[0].shortagePct))) {
              lotShortage = parseFloat(inwardTxs[0].shortagePct) || 0;
              rawMtr = computeRawMeters(lotFinishedMtr, lotShortage, challan.shortageMtr, challan.shortageMode);
            }

            // EXACT ZEROING GUARANTEE
            if (availRaw > 0 && Math.abs(rawMtr - availRaw) <= 2.0) {
              rawMtr = parseFloat(availRaw.toFixed(3));
            } else if (availRaw > 0 && rawMtr > availRaw && (rawMtr - availRaw) <= 5.0) {
              rawMtr = parseFloat(availRaw.toFixed(3));
            }
          }

          const outwardTx = new FabricTransaction({
            type: 'OUTWARD',
            fabricQuality: fabricName,
            panna: panna || '',
            lotNo: lotNum,
            qty: rawMtr,
            shortagePct: lotShortage,
            date: challan.date,
            jobNo: jobNo || '',
            partyName: partyName || '',
            billTo: billTo || partyName || '',
            challanNo: 'EDP-' + challan.challanNo,
            forceAllowNegative: true,
            notes: `Auto: EDP-${challan.challanNo} | Lot #${lot || 'N/A'} | Dispatched=${groupMtr}m${lotWasteShare > 0 ? ` + West=${lotWasteShare}m (${lotFinishedMtr}m)` : ''} + ${lotShortage}% shortage = ${rawMtr}m raw`,
          });
          await outwardTx.save();
          createdTxIds.push(outwardTx._id);
        }
        challan.fabricOutwardIds = createdTxIds;
        challan.proportionalWasteMtr = challanProportionalWaste;
        await FabricChallan.findByIdAndUpdate(challan._id, { 
          $set: { 
            fabricOutwardIds: createdTxIds,
            proportionalWasteMtr: challanProportionalWaste
          } 
        });
      } catch (txErr) {
        console.error('Warning: Failed to auto-create fabric outward transactions:', txErr.message);
      }
    }

    // ── Sync deliveredMtr & deliveryStatus to linked JobCard(s) ──────────────
    if (jobNo) {
      await syncJobCardDeliveryTotals(jobNo);
    }

    // Auto-sync Fabric Challan to Sister Company's Raw Material Inward if party is a sister company
    try {
      const { syncFabricChallanToSisterRawMaterial } = require('../utils/sisterCompanySync');
      await syncFabricChallanToSisterRawMaterial(challan);
    } catch (syncErr) {
      console.warn('[fabricChallan.createChallan] Sister company sync warning:', syncErr.message);
    }

    res.status(201).json({ success: true, data: challan });
  } catch (error) {
    console.error('Error creating fabric challan:', error);
    res.status(500).json({ success: false, error: error.message });
  }
};

// ── GET /fabric-challan ────────────────────────────────────────────────────
const getChallans = async (req, res) => {
  try {
    const { dateStart, dateEnd, search, status, jobNo, page = 1, limit = 500 } = req.query;
    const filter = {};
    const andConditions = [];

    if (jobNo) {
      const jStr = String(jobNo).trim();
      const cleanNo = jStr.replace(/^#?JOB\s*NO\.?\s*[-:]?\s*/i, '').trim();
      const digits = cleanNo.match(/\d+/)?.[0];
      const jOr = [
        { jobNo: jStr },
        { jobNo: new RegExp('\\b' + cleanNo.replace(/[-[\]{}()*+?.,\\^$|#\s]/g, '\\$&') + '\\b', 'i') }
      ];
      if (digits) {
        jOr.push({ jobNo: new RegExp('\\b' + digits + '\\b', 'i') });
      }
      andConditions.push({ $or: jOr });
    }

    if (status && status !== 'All') {
      const statuses = String(status).split(',').map(s => s.trim().toUpperCase()).filter(Boolean);
      const hasPending = statuses.includes('PENDING');
      const hasInvoiced = statuses.includes('INVOICED');
      if (hasPending && !hasInvoiced) {
        andConditions.push({ status: { $ne: 'INVOICED' } });
      } else if (hasInvoiced && !hasPending) {
        andConditions.push({ status: 'INVOICED' });
      } else if (!hasPending && !hasInvoiced && statuses.length > 0) {
        andConditions.push({ status: { $in: statuses } });
      }
    }

    if (dateStart || dateEnd) {
      const dsStr = dateStart ? String(dateStart).split('T')[0] : '';
      const deStr = dateEnd ? String(dateEnd).split('T')[0] : '';

      const dsLocal = dsStr ? new Date(`${dsStr}T00:00:00.000`) : null;
      const deLocal = deStr ? new Date(`${deStr}T23:59:59.999`) : null;

      const dsUtc = dsStr ? new Date(`${dsStr}T00:00:00.000Z`) : null;
      const deUtc = deStr ? new Date(`${deStr}T23:59:59.999Z`) : null;

      const dateConditions = [];
      if (dsStr && deStr) {
        dateConditions.push({ date: { $gte: dsLocal, $lte: deLocal } });
        dateConditions.push({ date: { $gte: dsUtc, $lte: deUtc } });
        dateConditions.push({ date: { $gte: dsStr, $lte: deStr } });
      } else if (dsStr) {
        dateConditions.push({ date: { $gte: dsLocal } });
        dateConditions.push({ date: { $gte: dsUtc } });
        dateConditions.push({ date: { $gte: dsStr } });
      } else if (deStr) {
        dateConditions.push({ date: { $lte: deLocal } });
        dateConditions.push({ date: { $lte: deUtc } });
        dateConditions.push({ date: { $lte: deStr } });
      }

      if (dateConditions.length > 0) {
        andConditions.push({ $or: dateConditions });
      }
    }

    if (search) {
      const rawSearch = String(search).trim();
      const safeSearch = rawSearch.replace(/[-[\]{}()*+?.,\\^$|#\s]/g, '\\$&');
      const re = new RegExp(safeSearch, 'i');

      // Strip optional "EDP-" or "EDP" prefix to extract pure number
      const cleanSearch = rawSearch.replace(/^EDP-?/i, '').trim();
      const numMatch = cleanSearch.match(/^\d+$/) || rawSearch.match(/\d+/);
      const numVal = numMatch ? parseInt(numMatch[0], 10) : null;

      const searchConditions = [
        { partyName: re },
        { fabricName: re },
        { jobNo: re },
        { designNo: re },
        { colour: re },
        { lotNo: re },
        { vendorChallanNo: re },
        { billTo: re },
        { shipTo: re },
        { deliveryBy: re },
        { notes: re },
        { 'tpDetails.lotNo': re },
      ];

      if (numVal !== null && !isNaN(numVal)) {
        searchConditions.push({ challanNo: numVal });
        searchConditions.push({ lotNo: String(numVal) });
      }

      andConditions.push({ $or: searchConditions });
    }

    if (andConditions.length > 0) {
      filter.$and = andConditions;
    }

    const parsedPage = Math.max(1, parseInt(page, 10) || 1);
    const parsedLimit = Math.min(1000, Math.max(1, parseInt(limit, 10) || 500));
    const parsedOffset = (parsedPage - 1) * parsedLimit;
    const runQuery = () => FabricChallan.find(filter)
      .sort({ challanNo: -1 })
      .skip(parsedOffset)
      .limit(parsedLimit)
      .lean();

    const isDefaultCacheable = !search;
    const challanCacheKey = `challans:${parsedPage}:${parsedLimit}:${status || ''}:${jobNo || ''}:${dateStart || ''}:${dateEnd || ''}`;
    const challans = isDefaultCacheable
      ? await withChallanListCache(challanCacheKey, runQuery)
      : await runQuery();

    res.json({ success: true, data: challans });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
};

// ── GET /fabric-challan/:id ────────────────────────────────────────────────
const getChallanById = async (req, res) => {
  try {
    const { id } = req.params;
    let challan = null;
    const mongoose = require('mongoose');
    if (mongoose.Types.ObjectId.isValid(id)) {
      challan = await FabricChallan.findById(id);
    }
    if (!challan) {
      challan = await FabricChallan.findOne({
        $or: [
          { challanNo: !isNaN(Number(id)) ? Number(id) : -1 },
          { id: id }
        ]
      });
    }
    if (!challan) {
      return res.status(404).json({ success: false, message: 'Fabric Challan not found' });
    }
    res.json({ success: true, data: challan, challan });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
};

// ── PUT /fabric-challan/:id ────────────────────────────────────────────────
const updateChallan = async (req, res) => {
  try {
    const { id } = req.params;
    const {
      date, partyName,
      lotNo, vendorChallanNo, deliveryBy, fabricName, shortagePct, shortageMtr, shortageMode,
      jobNo, designNo, colour, panna,
      tpDetails, pcs, notes,
      billTo, shipTo,
    } = req.body;

    const challan = await FabricChallan.findById(id);
    if (!challan) {
      return res.status(404).json({ success: false, error: 'Challan not found' });
    }
    const oldJobNo = challan.jobNo;

    if (date !== undefined) challan.date = new Date(date);
    if (partyName !== undefined) challan.partyName = partyName;
    if (vendorChallanNo !== undefined) challan.vendorChallanNo = vendorChallanNo;
    if (deliveryBy !== undefined) challan.deliveryBy = deliveryBy;
    if (fabricName !== undefined) challan.fabricName = fabricName;
    if (shortageMode !== undefined) challan.shortageMode = shortageMode === 'mtr' ? 'mtr' : 'pct';
    if (shortagePct !== undefined) challan.shortagePct = shortagePct !== '' && shortagePct != null ? parseFloat(shortagePct) : null;
    if (shortageMtr !== undefined) challan.shortageMtr = shortageMtr !== '' && shortageMtr != null ? parseFloat(shortageMtr) : null;
    if (jobNo !== undefined) challan.jobNo = jobNo;
    if (designNo !== undefined) challan.designNo = designNo;
    if (colour !== undefined) challan.colour = colour;
    if (panna !== undefined) challan.panna = panna;
    if (pcs !== undefined) challan.pcs = pcs !== '' && pcs != null ? parseInt(pcs) : 0;
    if (billTo !== undefined) challan.billTo = billTo;
    if (shipTo !== undefined) challan.shipTo = shipTo;
    if (notes !== undefined) challan.notes = notes;
    if (req.body.createdBy !== undefined && req.body.createdBy) {
      challan.createdBy = req.body.createdBy;
    } else if (!challan.createdBy && (req.user?.fullName || req.user?.name)) {
      challan.createdBy = req.user?.fullName || req.user?.name;
    }

    const rawDetails = tpDetails !== undefined ? (Array.isArray(tpDetails) ? tpDetails : []) : challan.tpDetails;
    const details = await enrichTpDetailsWithJobs(rawDetails, challan.jobNo || '');
    const rawLotStr = lotNo !== undefined ? String(lotNo) : challan.lotNo;
    const effShortage = challan.shortagePct != null ? challan.shortagePct : (challan.shortageMtr && challan.totalMtr > 0 ? (challan.shortageMtr / challan.totalMtr) * 100 : 0);

    const initialTotals = computeTotals(details);
    const effectiveTotalMtrPre = initialTotals.totalMtr > 0 ? initialTotals.totalMtr : (parseFloat(req.body.totalMtr) || parseFloat(req.body.pcs) || challan.totalMtr || 0);

    // Calculate proportional fusing wastage for this challan (e.g. 50m of 100m fresh takes 50% of west mtr)
    let challanProportionalWaste = 0;
    if (challan.jobNo && effectiveTotalMtrPre > 0) {
      try {
        const { totalFresh, totalWaste } = await getLinkedJobFusingMetrics(challan.jobNo);
        if (totalWaste > 0) {
          const baseFresh = totalFresh > 0 ? totalFresh : effectiveTotalMtrPre;
          const ratio = Math.min(1.0, effectiveTotalMtrPre / baseFresh);
          challanProportionalWaste = parseFloat((ratio * totalWaste).toFixed(3));
        }
      } catch (wErr) {
        console.warn('Failed to calculate proportional fusing wastage for challan on update:', wErr.message);
      }
    }

    // Run program-side automated lot allocation (preserving user-specified TP lots)
    const { sanitizedDetails, finalLotNoStr, lotGroups } = await allocateLotsForChallan(
      challan.fabricName,
      challan.panna,
      rawLotStr,
      details,
      effShortage,
      challan.challanNo ? 'EDP-' + challan.challanNo : null,
      challanProportionalWaste,
      effectiveTotalMtrPre
    );

    const { totalMtr, totalTp } = computeTotals(sanitizedDetails);
    const effectiveTotalMtr = totalMtr > 0 ? totalMtr : effectiveTotalMtrPre;

    // If details array was empty but effectiveTotalMtr > 0 and a lot is specified, register lot group
    if (Object.keys(lotGroups).length === 0 && effectiveTotalMtr > 0 && (rawLotStr || finalLotNoStr)) {
      const primaryLot = String(rawLotStr || finalLotNoStr).split(',')[0].trim();
      if (primaryLot) {
        lotGroups[primaryLot] = effectiveTotalMtr;
      }
    }

    // ── Stock Sufficiency Validation: Selected lot(s) must have enough fabric with wastage & shortage ──
    const stockCheck = await validateLotStockSufficiency({
      lotGroups,
      totalMtr: effectiveTotalMtr,
      challanProportionalWaste,
      shortagePct: challan.shortagePct,
      shortageMtr: challan.shortageMtr,
      shortageMode: challan.shortageMode,
      excludeChallanNo: challan.challanNo ? 'EDP-' + challan.challanNo : null
    });

    if (!stockCheck.valid) {
      return res.status(400).json({
        success: false,
        error: stockCheck.error,
        lotNo: stockCheck.lotNo,
        availableStock: stockCheck.availableStock,
        requiredStock: stockCheck.requiredStock,
        deficit: stockCheck.deficit
      });
    }

    challan.tpDetails = sanitizedDetails;
    challan.lotNo = finalLotNoStr;
    challan.totalMtr = totalMtr;
    challan.totalTp = totalTp;
    challan.proportionalWasteMtr = challanProportionalWaste;

    await challan.save();

    // ── Sync OUTWARD fabric transactions: delete old, create new ──────────────
    try {
      // Purge any pre-existing outward transaction for this challan (by ID or matching challanNo)
      if (challan.fabricOutwardId) {
        await FabricTransaction.findByIdAndDelete(challan.fabricOutwardId);
        challan.fabricOutwardId = null;
      }
      if (challan.fabricOutwardIds && challan.fabricOutwardIds.length > 0) {
        await FabricTransaction.deleteMany({ _id: { $in: challan.fabricOutwardIds } });
        challan.fabricOutwardIds = [];
      }
      if (challan.challanNo) {
        await FabricTransaction.deleteMany({
          type: 'OUTWARD',
          challanNo: 'EDP-' + challan.challanNo
        });
      }

      if (challan.fabricName && challan.totalMtr > 0 && Object.keys(lotGroups).length > 0) {
        // Calculate proportional fusing wastage for this challan (e.g. 50m of 100m fresh takes 50% of west mtr)
        let challanProportionalWaste = 0;
        if (challan.jobNo && challan.totalMtr > 0) {
          try {
            const { totalFresh, totalWaste } = await getLinkedJobFusingMetrics(challan.jobNo);
            if (totalWaste > 0) {
              const baseFresh = totalFresh > 0 ? totalFresh : challan.totalMtr;
              const ratio = Math.min(1.0, challan.totalMtr / baseFresh);
              challanProportionalWaste = parseFloat((ratio * totalWaste).toFixed(3));
            }
          } catch (wErr) {
            console.warn('Failed to calculate proportional fusing wastage for challan on update:', wErr.message);
          }
        }

        const createdTxIds = [];
        for (const [lot, groupMtr] of Object.entries(lotGroups)) {
          const lotNum = parseLotNo(lot);
          let lotShortage = challan.shortagePct != null ? challan.shortagePct : 0;

          // Proportional share of wastage for this lot
          const lotWasteShare = challan.totalMtr > 0
            ? parseFloat(((groupMtr / challan.totalMtr) * challanProportionalWaste).toFixed(3))
            : 0;
          const lotFinishedMtr = parseFloat((groupMtr + lotWasteShare).toFixed(3));

          let rawMtr = computeRawMeters(lotFinishedMtr, lotShortage, challan.shortageMtr, challan.shortageMode);

          if (lotNum) {
            const inwardTxs = await FabricTransaction.find({ type: 'INWARD', lotNo: lotNum }).lean();
            const outwardTxs = await FabricTransaction.find({ type: 'OUTWARD', lotNo: lotNum }).lean();
            
            const totalIn = inwardTxs.reduce((s, t) => s + (t.qty || 0), 0);
            const totalOut = outwardTxs.reduce((s, t) => s + (t.qty || 0), 0);
            const availRaw = Math.max(0, totalIn - totalOut);

            if (inwardTxs.length > 0 && inwardTxs[0].shortagePct != null && !isNaN(parseFloat(inwardTxs[0].shortagePct))) {
              lotShortage = parseFloat(inwardTxs[0].shortagePct) || 0;
              rawMtr = computeRawMeters(lotFinishedMtr, lotShortage, challan.shortageMtr, challan.shortageMode);
            }

            // EXACT ZEROING GUARANTEE
            if (availRaw > 0 && Math.abs(rawMtr - availRaw) <= 2.0) {
              rawMtr = parseFloat(availRaw.toFixed(3));
            } else if (availRaw > 0 && rawMtr > availRaw && (rawMtr - availRaw) <= 5.0) {
              rawMtr = parseFloat(availRaw.toFixed(3));
            }
          }

          const outwardTx = new FabricTransaction({
            type: 'OUTWARD',
            fabricQuality: challan.fabricName,
            panna: challan.panna || '',
            lotNo: lotNum,
            qty: rawMtr,
            shortagePct: lotShortage,
            date: challan.date,
            jobNo: challan.jobNo || '',
            partyName: challan.partyName || '',
            billTo: challan.billTo || challan.partyName || '',
            challanNo: 'EDP-' + challan.challanNo,
            forceAllowNegative: true,
            notes: `Auto: EDP-${challan.challanNo} | Lot #${lot || 'N/A'} | Dispatched=${groupMtr}m${lotWasteShare > 0 ? ` + West=${lotWasteShare}m (${lotFinishedMtr}m)` : ''} + ${lotShortage}% shortage = ${rawMtr}m raw`,
          });
          await outwardTx.save();
          createdTxIds.push(outwardTx._id);
        }
        challan.fabricOutwardIds = createdTxIds;
        challan.proportionalWasteMtr = challanProportionalWaste;
        await FabricChallan.findByIdAndUpdate(challan._id, { 
          $set: { 
            fabricOutwardIds: createdTxIds,
            proportionalWasteMtr: challanProportionalWaste
          } 
        });
      }
    } catch (txErr) {
      console.error('Warning: Failed to sync fabric outward transactions on update:', txErr.message);
    }

    // ── Resync linked Job Card delivered metrics (both previous and updated job lists) ──
    const combinedSyncTokens = [oldJobNo, challan.jobNo]
      .filter(Boolean)
      .join(',');
    if (combinedSyncTokens) {
      await syncJobCardDeliveryTotals(combinedSyncTokens);
    }

    res.json({ success: true, data: challan });
  } catch (error) {
    console.error('Error updating fabric challan:', error);
    res.status(500).json({ success: false, error: error.message });
  }
};

// ── DELETE /fabric-challan/:id ─────────────────────────────────────────────
const deleteChallan = async (req, res) => {
  try {
    const challan = await FabricChallan.findById(req.params.id);
    if (!challan) {
      return res.status(404).json({ success: false, error: 'Challan not found' });
    }

    // Remove the linked outward fabric transactions first
    if (challan.fabricOutwardId) {
      try {
        await FabricTransaction.findByIdAndDelete(challan.fabricOutwardId);
      } catch (txErr) {
        console.error('Warning: Failed to delete linked fabric outward:', txErr.message);
      }
    }
    if (challan.fabricOutwardIds && challan.fabricOutwardIds.length > 0) {
      try {
        await FabricTransaction.deleteMany({ _id: { $in: challan.fabricOutwardIds } });
      } catch (txErr) {
        console.error('Warning: Failed to delete linked fabric outward:', txErr.message);
      }
    }

    // Failsafe: delete any outward transaction that matches this challan no (e.g. EDP-1)
    if (challan.challanNo) {
      try {
        await FabricTransaction.deleteMany({
          type: 'OUTWARD',
          challanNo: 'EDP-' + challan.challanNo
        });
      } catch (txErr) {
        console.error('Warning: Failsafe deletion of outward transactions failed:', txErr.message);
      }
    }

    const jobNoToDelete = challan.jobNo;
    await FabricChallan.findByIdAndDelete(req.params.id);
    if (jobNoToDelete) {
      await syncJobCardDeliveryTotals(jobNoToDelete);
    }
    res.json({ success: true, message: 'Challan and linked fabric outward deleted' });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
};

// ── POST /fabric-challan/reset-all ─────────────────────────────────────────
const resetAllChallans = async (req, res) => {
  try {
    await FabricChallan.deleteMany({});
    await FabricTransaction.deleteMany({ challanNo: { $regex: /^EDP-/i } });
    await JobCard.updateMany({}, { $set: { deliveredMtr: 0, deliveryStatus: 'Delivery Pending' } });
    res.json({ success: true, message: 'All fabric challans and linked transactions reset successfully. Next Challan No will start at 1.' });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
};

// ── Discreet Internal Turnaround Code Helper (DD:HH:MM in Challan JobCard order, no Job No) ──
const buildDiscreetTurnaroundCode = async (challan, preloadedJobCards = null) => {
  try {
    if (!challan) return '';

    // Collect unique Job No tokens in the exact order they appear on the Challan
    const orderedTokens = [];
    const seenTokens = new Set();
    const pushTokens = (val) => {
      if (!val) return;
      String(val).split(/[,/&]+/).forEach((part) => {
        const clean = part.trim();
        const key = clean.replace(/^job\s*no\.?\s*[-:]?\s*/i, '').trim().toLowerCase();
        if (clean && key && !seenTokens.has(key)) {
          seenTokens.add(key);
          orderedTokens.push({ raw: clean, key, digits: clean.replace(/[^0-9]/g, '') });
        }
      });
    };
    pushTokens(challan.jobNo);
    if (Array.isArray(challan.tpDetails)) challan.tpDetails.forEach((tp) => pushTokens(tp?.jobNo));
    if (Array.isArray(challan.tpEntries)) challan.tpEntries.forEach((tp) => pushTokens(tp?.jobNo));
    if (Array.isArray(challan.items)) challan.items.forEach((it) => pushTokens(it?.jobNo));

    let matchedJobs = Array.isArray(preloadedJobCards) && preloadedJobCards.length > 0 ? preloadedJobCards : null;

    if (!matchedJobs) {
      if (orderedTokens.length === 0) return '';
      const orConds = [];
      for (const tok of orderedTokens) {
        orConds.push({ jobNo: tok.raw });
        if (tok.digits && tok.digits.length >= 2) {
          orConds.push({ jobNo: { $regex: new RegExp(`(^|[^0-9])${tok.digits}$`, 'i') } });
        }
      }
      if (orConds.length === 0) return '';
      matchedJobs = await JobCard.find({ $or: orConds })
        .select('_id jobNo created_date_time createdAt date')
        .lean();
    }

    if (!matchedJobs || matchedJobs.length === 0) return '';

    // Order matched JobCards strictly according to the Challan's JobCard order
    const orderedJobs = [];
    const usedIds = new Set();
    for (const tok of orderedTokens) {
      const found = matchedJobs.find((jc) => {
        const idStr = String(jc._id || jc.jobNo);
        if (usedIds.has(idStr)) return false;
        const jClean = String(jc.jobNo || '').replace(/^job\s*no\.?\s*[-:]?\s*/i, '').trim().toLowerCase();
        const jDigits = String(jc.jobNo || '').replace(/[^0-9]/g, '');
        return jClean === tok.key || (tok.digits && jDigits === tok.digits);
      });
      if (found) {
        usedIds.add(String(found._id || found.jobNo));
        orderedJobs.push(found);
      }
    }
    // Append any remaining preloaded job cards if not already included
    for (const jc of matchedJobs) {
      const idStr = String(jc._id || jc.jobNo);
      if (!usedIds.has(idStr)) {
        usedIds.add(idStr);
        orderedJobs.push(jc);
      }
    }

    // Resolve challan timestamp (prefer exact createdAt, fallback to ObjectId timestamp or date)
    const challanEndMs = (() => {
      const candidates = [
        challan.createdAt,
        challan.created_date_time,
        challan._id && typeof challan._id.getTimestamp === 'function' ? challan._id.getTimestamp() : null,
        challan.date
      ];
      for (const c of candidates) {
        if (!c) continue;
        const t = new Date(c).getTime();
        if (Number.isFinite(t) && t > 0) return t;
      }
      return Date.now();
    })();

    const segments = [];
    const pad2 = (n) => String(n).padStart(2, '0');

    for (const jc of orderedJobs) {
      const startRaw = jc.created_date_time || jc.createdAt || (jc._id && typeof jc._id.getTimestamp === 'function' ? jc._id.getTimestamp() : null) || jc.date;
      const startMs = startRaw ? new Date(startRaw).getTime() : NaN;
      if (!Number.isFinite(startMs) || startMs <= 0) continue;

      const diffMs = Math.max(0, challanEndMs - startMs);
      const totalMins = Math.floor(diffMs / 60000);
      const days = Math.floor(totalMins / (24 * 60));
      const hours = Math.floor((totalMins % (24 * 60)) / 60);
      const mins = totalMins % 60;
      segments.push(`${pad2(days)}:${pad2(hours)}:${pad2(mins)}`);
    }

    if (segments.length === 0) return '';
    return `REF: ${segments.slice(0, 6).join(' | ')}`;
  } catch (err) {
    console.warn('[ChallanTurnaroundCode] non-fatal error:', err.message);
    return '';
  }
};

// ── GET /fabric-challan/:id/pdf ───────────────────────────────────────────
const downloadChallanPdf = async (req, res) => {
  try {
    const PDFDocument = require('pdfkit');
    const path = require('path');
    const fs = require('fs');

    const challan = await FabricChallan.findById(req.params.id).lean();
    if (!challan) {
      return res.status(404).json({ error: 'Challan not found' });
    }

    // ── Phase 3: Digital QR Code Verification Buffer Generation ──
    const { generateChallanQrBuffer } = require('./challanVerification.controller');
    let qrBuffer = null;
    try {
      const qrUuid = challan.verificationUuid || String(challan._id);
      qrBuffer = await generateChallanQrBuffer(qrUuid);
    } catch (qrErr) {
      console.warn('Could not generate verification QR buffer:', qrErr.message);
    }

    const doc = new PDFDocument({ margin: 28, size: 'A4', autoFirstPage: true });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Content-Disposition', `attachment; filename="EDP-${challan.challanNo || 'preview'}.pdf"`);
    doc.pipe(res);

    const PW = 595, PH = 842, ML = 45, MR = 28;
    const contentWidth = PW - ML - MR;

    let billTo = challan.billTo || '';
    let shipTo = challan.shipTo || '';
    if (!billTo || !shipTo) {
      if (challan.jobNo) {
        try {
          const job = await JobCard.findOne({ jobNo: challan.jobNo });
          if (job) {
            if (!billTo) billTo = job.billTo || '';
            if (!shipTo) shipTo = job.shipTo || '';
          }
        } catch (e) {
          console.warn('Failed to find job card info', e);
        }
      }
    }
    if (!billTo) billTo = '—';
    if (!shipTo) shipTo = '—';

    const selectedLogoName = 'Logo.png';
    const logoPath = path.join(__dirname, selectedLogoName);

    const formattedDate = challan.date ? new Date(challan.date).toLocaleDateString('en-IN', {
      day: '2-digit', month: '2-digit', year: 'numeric'
    }) : '—';

    const activeTps = (challan.tpDetails || [])
      .filter(tp => tp.tpMeter != null && parseFloat(tp.tpMeter) > 0);

    const activeCount = activeTps.length;
    const tpColsCount = activeCount <= 10 ? 1 : activeCount <= 20 ? 2 : 3;
    const tpColWidth = contentWidth / tpColsCount;
    const rowsPerCol = Math.ceil(activeCount / tpColsCount);
    const tpRowHeight = rowsPerCol > 14 ? 18 : rowsPerCol > 11 ? 21 : 25;
    const tableHeaderHeight = 24;
    const tpSectionY = MR + 98 + 68 + 34 + 34 + 10;
    const tpTableStartY = tpSectionY + 16;

    // Case-insensitive image path, base64 buffer, or remote CDN/R2 buffer resolver
    const resolveImagePath = resolveChallanImageBuffer;

    const findImageByDesignToken = (dName) => {
      if (!dName) return null;
      const clean = dName.trim().replace(/^ED-/i, '');
      const pattern = new RegExp(`^(ED-)?${clean.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\([^)]+\\)|\\s.*)?\\.(jpg|jpeg|png|webp)$`, 'i');

      const possibleDirs = [
        path.join(__dirname, '../../elite_edition_images'),
        path.join(__dirname, '../../../elite_edition_images'),
        '/home/ubuntu/elite_edition_images',
        path.join(__dirname, '../elite_edition_images'),
        path.join(__dirname, '../../Digital print'),
        path.join(__dirname, '../../../Digital print'),
        '/home/ubuntu/Digital print'
      ];

      for (const pDir of possibleDirs) {
        if (fs.existsSync(pDir)) {
          try {
            const files = fs.readdirSync(pDir);
            const matchedFile = files.find(f => pattern.test(f));
            if (matchedFile) return path.join(pDir, matchedFile);
          } catch (e) {}
        }
      }
      return null;
    };

    const allDesignImages = [];
    const addedKeys = new Set();

    const addImageItem = (p, designNameOrNo, jobNoStr, colorStr) => {
      if (!p) return;
      const key = typeof p === 'string' ? p : p.toString('base64').substring(0, 80);
      if (!addedKeys.has(key)) {
        addedKeys.add(key);
        allDesignImages.push({
          path: p,
          designNo: designNameOrNo || challan.designNo || '—',
          jobNo: jobNoStr || challan.jobNo || '—',
          color: colorStr || challan.colour || '—'
        });
      }
    };

    // Collect all design tokens from Challan and all attached Job Cards
    const allDesignNames = new Set();
    if (challan.designNo) {
      String(challan.designNo).split(/[,\s&]+/).forEach(s => {
        if (s.trim()) allDesignNames.add(s.trim());
      });
    }

    const rawJobTokens = [
      ...String(challan.jobNo || '').split(/[,\s&]+/).map(s => s.trim().replace(/^#?JOB\s*NO\.?\s*[-:]?\s*/i, '')),
      ...(Array.isArray(challan.tpDetails) ? challan.tpDetails.map(tp => String(tp.jobNo || '').trim().replace(/^#?JOB\s*NO\.?\s*[-:]?\s*/i, '')) : [])
    ].filter(Boolean);

    const seenJobNos = new Set();
    const foundJobCards = [];
    for (const jNo of rawJobTokens) {
      try {
        const cleanNo = jNo.replace(/\D/g, '');
        if (!cleanNo && !jNo) continue;
        if (cleanNo && seenJobNos.has(cleanNo)) continue;
        if (cleanNo) seenJobNos.add(cleanNo);

        const job = await JobCard.findOne({
          $or: [
            { jobNo: jNo },
            { jobNo: `JOB-${cleanNo}` },
            { jobNo: `JOB NO.- ${cleanNo}` },
            { jobNo: cleanNo },
            { jobNo: Number(cleanNo) }
          ]
        }).lean();
        if (job) {
          foundJobCards.push(job);
          if (job.designNo) {
            String(job.designNo).split(/[,\s&]+/).forEach(s => { if (s.trim()) allDesignNames.add(s.trim()); });
          }
          if (job.designName) {
            String(job.designName).split(/[,\s&]+/).forEach(s => { if (s.trim()) allDesignNames.add(s.trim()); });
          }
        }
      } catch (e) {}
    }

    // Build lookup maps for attached JobCards so each design gets its specific JobNo & Color
    const jobByDesignMap = new Map();
    foundJobCards.forEach(job => {
      const jNoStr = job.jobNo || '—';
      const cStr = job.colors || job.colourMatching || '—';
      const dNoStr = job.designNo || job.designName || '';

      if (dNoStr) {
        const cleanD = dNoStr.trim().toLowerCase();
        jobByDesignMap.set(cleanD, { jobNo: jNoStr, color: cStr, designNo: dNoStr });
        jobByDesignMap.set(cleanD.replace(/^ed-/i, ''), { jobNo: jNoStr, color: cStr, designNo: dNoStr });
      }
    });

    // Helper to get specific JobNo and Color for a given design token
    const getJobAndColorForDesign = (dName) => {
      if (!dName) return { jobNo: '—', color: '—' };
      const clean = dName.trim().toLowerCase();
      if (jobByDesignMap.has(clean)) return jobByDesignMap.get(clean);
      const cleanNoPrefix = clean.replace(/^ed-/i, '');
      if (jobByDesignMap.has(cleanNoPrefix)) return jobByDesignMap.get(cleanNoPrefix);

      // If only 1 Job Card is attached to the challan, use it!
      if (foundJobCards.length === 1) {
        return {
          jobNo: foundJobCards[0].jobNo || '—',
          color: foundJobCards[0].colors || foundJobCards[0].colourMatching || '—'
        };
      }

      return { jobNo: '—', color: '—' };
    };

    // 1. Process attached JobCards directly (if they have images)
    for (const job of foundJobCards) {
      const jNoStr = job.jobNo || '—';
      const cStr = job.colors || job.colourMatching || '—';
      const dNoStr = job.designNo || job.designName || 'Design';

      if (job.imageUrl1) {
        const p = await resolveImagePath(job.imageUrl1, dNoStr);
        if (p) addImageItem(p, dNoStr, jNoStr, cStr);
      }
      if (job.imageUrl2) {
        const p = await resolveImagePath(job.imageUrl2, dNoStr);
        if (p) addImageItem(p, `${dNoStr} (Alt)`, jNoStr, cStr);
      }
    }

    // 2. Search Design DB & physical images for all collected design tokens
    for (const dName of Array.from(allDesignNames)) {
      const cleanName = dName.replace(/^ED-/i, '');
      const { jobNo: specificJobNo, color: specificColor } = getJobAndColorForDesign(dName);

      try {
        const Design = require('../db/models/design.model');
        const dDoc = await Design.findOne({
          $or: [
            { designName: { $regex: new RegExp(`^(ED-)?${cleanName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') } },
            { designNo: { $regex: new RegExp(`^(ED-)?${cleanName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') } }
          ]
        }).lean();
        if (dDoc) {
          const finalColor = specificColor !== '—' ? specificColor : (dDoc.colors || dDoc.colourMatching || '—');
          if (dDoc.imageUrl) {
            const p = await resolveImagePath(dDoc.imageUrl, dDoc.designName || dDoc.designNo || dName);
            if (p) addImageItem(p, dDoc.designName || dDoc.designNo || dName, specificJobNo, finalColor);
          }
          if (dDoc.imageUrl2) {
            const p = await resolveImagePath(dDoc.imageUrl2, dDoc.designName || dDoc.designNo || dName);
            if (p) addImageItem(p, `${dDoc.designName || dDoc.designNo || dName} (Alt)`, specificJobNo, finalColor);
          }
        }
      } catch (e) {}

      const foundFile = findImageByDesignToken(dName);
      if (foundFile) {
        addImageItem(foundFile, dName, specificJobNo, specificColor);
      } else {
        try {
          const p = await resolveImagePath('', dName);
          if (p) addImageItem(p, dName, specificJobNo, specificColor);
        } catch (e) {}
      }
    }

    const firstDesignImg = allDesignImages.length > 0 ? { path: allDesignImages[0].path, label: `Design: ${allDesignImages[0].designNo}` } : null;

    const hasNotes = !!(challan.notes && challan.notes.trim());
    const hasPcs = !!(challan.pcs);
    const discreetRefCode = await buildDiscreetTurnaroundCode(challan, foundJobCards);

    // ── Resolve Creator Name for Authorized Signature ──
    let creatorName = (challan.createdByName || challan.createdBy || '').trim();
    const mongoose = require('mongoose');
    if (creatorName && mongoose.Types.ObjectId.isValid(creatorName)) {
      try {
        const User = require('../db/models/user.model');
        const u = await User.findById(creatorName).lean();
        if (u && (u.name || u.fullName)) {
          creatorName = u.fullName || u.name;
        }
      } catch (e) {}
    }
    if (!creatorName || mongoose.Types.ObjectId.isValid(creatorName)) {
      if (foundJobCards && foundJobCards.length > 0) {
        const jc = foundJobCards[0];
        const jcCreator = (jc.createdByName || jc.createdBy || '').trim();
        if (jcCreator && mongoose.Types.ObjectId.isValid(jcCreator)) {
          try {
            const User = require('../db/models/user.model');
            const u = await User.findById(jcCreator).lean();
            if (u && (u.name || u.fullName)) {
              creatorName = u.fullName || u.name;
            }
          } catch (e) {}
        } else if (jcCreator) {
          creatorName = jcCreator;
        }
      }
    }
    if (!creatorName || mongoose.Types.ObjectId.isValid(creatorName)) {
      creatorName = 'HASI';
    }

    const resolvedCompany = challan.companyEntity || 'Elite Digital Print';
    const {
      getCompanyBrandColor,
      tintColor,
      getDuplicateLighterColor,
      isMeaningfulValue
    } = require('../utils/departmentThemeHelper');
    const companyBrandColor = getCompanyBrandColor(resolvedCompany);
    const duplicateBrandColor = getDuplicateLighterColor(companyBrandColor);

    const PrintConfig = require('../db/models/printConfig.model');
    let companyConfig = await PrintConfig.findOne({ companyEntity: resolvedCompany }).lean();
    if (!companyConfig) {
      companyConfig = await PrintConfig.findOne({ companyEntity: { $regex: new RegExp(`^${resolvedCompany.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') } }).lean();
    }
    if (!companyConfig) {
      companyConfig = await PrintConfig.findOne({ isConfig: true }).lean() || {};
    }
    const isDirectConfig = companyConfig.companyEntity === resolvedCompany;
    const compGstin = (isDirectConfig && companyConfig.companyGstin) ? companyConfig.companyGstin : (companyConfig.companyGstin || '');
    const compPhone = (isDirectConfig && companyConfig.companyPhone) ? companyConfig.companyPhone : (companyConfig.companyPhone || '');
    const compAddress = (isDirectConfig && companyConfig.companyAddress) ? companyConfig.companyAddress : (companyConfig.companyAddress || '');

    let prefix = 'EDP-';
    const normComp = resolvedCompany.toLowerCase().replace(/[\s_-]+/g, '');
    if (normComp === 'ethnowear' || normComp === 'ew') prefix = 'EW-';
    else if (normComp === 'elitestitching' || normComp === 'es') prefix = 'ES-';
    else if (normComp === 'eliteedition' || normComp === 'ee') prefix = 'EE-';
    else if (normComp === 'elitefabtex' || normComp === 'ef') prefix = 'EF-';
    else if (normComp === 'sobise' || normComp === 'so') prefix = 'SO-';
    else if (normComp === 'yamunaji' || normComp === 'yj') prefix = 'YJ-';
    else if (normComp === 'eliteonline' || normComp === 'eon') prefix = 'EON-';
    else if (normComp === 'exedp') prefix = 'EXEDP-';

    const rawChNo = String(challan.challanNo || '');
    const challanValue = rawChNo ? (rawChNo.startsWith(prefix) ? rawChNo : `${prefix}${rawChNo}`) : '';

    // Original uses 100% department brand color; Duplicate uses exact same department color at 50% lighter
    const getColor = (colorStr, isColorPage) => {
      if (isColorPage) {
        if (colorStr === '#0000ff') return companyBrandColor;
        return colorStr;
      }
      if (colorStr === '#0000ff') return duplicateBrandColor;
      if (colorStr === '#dc2626') return tintColor('#dc2626', 0.45);
      if (colorStr === '#10b981') return tintColor('#10b981', 0.45);
      if (colorStr === '#475569') return '#64748b';
      if (colorStr === '#0f172a') return '#334155';
      return tintColor(colorStr, 0.50);
    };

    const renderPage = (isColorPage) => {
      const pageTintBg = isColorPage ? tintColor(companyBrandColor, 0.94) : tintColor(duplicateBrandColor, 0.08);

      // Draw border
      doc.strokeColor(getColor('#0000ff', isColorPage)).lineWidth(1)
         .rect(ML, MR, contentWidth, PH - 2 * MR).stroke();

      // Copy Label
      const copyBadge = isColorPage ? 'ORIGINAL FOR CONSIGNEE' : 'DUPLICATE FOR TRANSPORTER';
      doc.fillColor(getColor('#0000ff', isColorPage)).fontSize(7.5).font('Helvetica-Bold')
         .text(copyBadge, ML, MR - 12, { width: contentWidth, align: 'right' });

      // Top line texts (only render GST / Phone if present)
      if (isMeaningfulValue(compGstin)) {
        doc.fillColor(getColor('#0000ff', isColorPage)).fontSize(10.5).font('Helvetica')
          .text(`GST : ${compGstin}`, ML + 12, MR + 4, { lineBreak: false });
      }
      doc.fillColor(getColor('#0000ff', isColorPage)).fontSize(10.5).font('Helvetica-Bold')
        .text('|| Shree Ganeshay Namah ||', ML, MR + 4, { width: contentWidth, align: 'center', lineBreak: false });
      if (isMeaningfulValue(compPhone)) {
        doc.fillColor(getColor('#0000ff', isColorPage)).fontSize(10.5).font('Helvetica')
          .text(`Mo. ${compPhone}`, ML, MR + 4, { width: contentWidth - 12, align: 'right', lineBreak: false });
      }

      doc.strokeColor(getColor('#0000ff', isColorPage)).lineWidth(0.5)
        .moveTo(ML, MR + 14).lineTo(PW - MR, MR + 14).stroke();

      // Logo
      if (fs.existsSync(logoPath)) {
        doc.image(logoPath, ML + (contentWidth - 130) / 2, MR + 29, { width: 130 });
      }

      // Digital QR Code Physical Document Verification Seal (Header Right Side)
      if (qrBuffer) {
        const qrSize = 42;
        const qrX = PW - MR - qrSize - 12;
        const qrY = MR + 18;
        try {
          doc.image(qrBuffer, qrX, qrY, { width: qrSize, height: qrSize });
          doc.fillColor(getColor('#0000ff', isColorPage)).fontSize(5.5).font('Helvetica-Bold')
            .text('SCAN TO VERIFY', qrX - 10, qrY + qrSize + 2, { width: qrSize + 20, align: 'center', lineBreak: false });
        } catch (qrDrawErr) {
          console.warn('Failed to draw header QR code on PDF:', qrDrawErr.message);
        }
      }

      // Pin & Address (only if address is configured)
      if (isMeaningfulValue(compAddress)) {
        const drawMapPin = (d, x, y) => {
          d.save();
          d.fillColor(getColor('#0000ff', isColorPage));
          d.translate(x, y);
          d.moveTo(0, 0)
           .bezierCurveTo(-4, -4, -4, -9, 0, -9)
           .bezierCurveTo(4, -9, 4, -4, 0, 0)
           .fill();
          d.fillColor('#ffffff')
           .circle(0, -5, 1.5)
           .fill();
          d.restore();
        };

        const addressText = compAddress;
        doc.fillColor(getColor('#0000ff', isColorPage)).fontSize(9.5).font('Helvetica-Bold');
        const textWidth = doc.widthOfString(addressText);
        const startX = ML + (contentWidth - textWidth) / 2;
        
        drawMapPin(doc, startX - 8, MR + 79 + 7);
        doc.text(addressText, startX, MR + 79, { lineBreak: false });
      }

      doc.strokeColor(getColor('#0000ff', isColorPage)).lineWidth(0.8)
        .moveTo(ML, MR + 94).lineTo(PW - MR, MR + 94).stroke();

      const startY = MR + 98;

      if (isMeaningfulValue(challan.partyName)) {
        doc.fillColor(getColor('#0000ff', isColorPage)).fontSize(12.5).font('Helvetica-Bold')
          .text('M/S:', ML + 12, startY + 6, { lineBreak: false });
        doc.fillColor(getColor('#0f172a', isColorPage)).fontSize(14.5).font('Helvetica-Bold')
          .text(String(challan.partyName).trim(), ML + 42, startY + 4, { lineBreak: false });
      }
        
      if (isMeaningfulValue(formattedDate)) {
        doc.fillColor(getColor('#0000ff', isColorPage)).fontSize(12.5).font('Helvetica-Bold')
          .text('DATE:', PW - MR - 260, startY + 6, { width: 48, align: 'right', lineBreak: false });
        doc.fillColor(getColor('#0f172a', isColorPage)).fontSize(13).font('Helvetica-Bold')
          .text(formattedDate, PW - MR - 210, startY + 6, { width: 80, align: 'left', lineBreak: false });
      }

      // CH. NO. label — right-aligned
      if (isMeaningfulValue(challanValue)) {
        const challanLabel = 'CH. NO.:';
        const rightEdge = PW - MR - 8;          
        const chNoValueW = 70;                   
        const chNoLabelW = 58;                   
        const chNoValueX = rightEdge - chNoValueW;
        const chNoLabelX = chNoValueX - chNoLabelW;

        doc.fillColor(getColor('#0000ff', isColorPage)).fontSize(12.5).font('Helvetica-Bold')
          .text(challanLabel, chNoLabelX, startY + 6, { width: chNoLabelW, align: 'right', lineBreak: false });

        doc.fillColor(getColor('#dc2626', isColorPage)).fontSize(14.5).font('Helvetica-Bold')
          .text(challanValue, chNoValueX, startY + 4, { width: chNoValueW, align: 'right', lineBreak: false });
      }

      doc.strokeColor(getColor('#0000ff', isColorPage)).lineWidth(0.6)
        .moveTo(ML, startY + 28).lineTo(PW - MR, startY + 28).stroke();

      function renderField(label, value, x, y, width, height) {
        doc.strokeColor(getColor('#0000ff', isColorPage)).lineWidth(0.5)
          .rect(x, y, width, height).stroke();

        doc.fillColor(getColor('#0000ff', isColorPage)).fontSize(9.5).font('Helvetica-Bold')
          .text(label.toUpperCase(), x + 6, y + 3, { width: width - 12, align: 'left', lineBreak: false });

        const valStr = String(value || '').trim();
        let fontSize = 12;
        if (valStr.length > 28) {
          fontSize = 7.5;
        } else if (valStr.length > 18) {
          fontSize = 8.5;
        } else if (valStr.length > 11) {
          fontSize = 9.5;
        }

        doc.fillColor(getColor('#0f172a', isColorPage)).fontSize(fontSize).font('Helvetica-Bold')
          .text(valStr, x + 6, y + 15, { width: width - 12, align: 'left', lineBreak: true, height: height - 16 });
      }

      // Dynamically render only populated Bill To / Ship To and Metadata fields
      let currentGridY = startY + 28;
      const hasBillTo = isMeaningfulValue(billTo);
      const hasShipTo = isMeaningfulValue(shipTo);
      if (hasBillTo && hasShipTo) {
        const halfWidth = contentWidth / 2;
        renderField('Bill to', billTo, ML, currentGridY, halfWidth, 34);
        renderField('Ship to', shipTo, ML + halfWidth, currentGridY, halfWidth, 34);
        currentGridY += 34;
      } else if (hasBillTo) {
        renderField('Bill to', billTo, ML, currentGridY, contentWidth, 34);
        currentGridY += 34;
      } else if (hasShipTo) {
        renderField('Ship to', shipTo, ML, currentGridY, contentWidth, 34);
        currentGridY += 34;
      }

      const rawMetaFields = [
        { label: 'Job No.', value: challan.jobNo },
        { label: 'Design No.', value: challan.designNo },
        { label: 'Lot No.', value: isMeaningfulValue(challan.lotNo) ? `#${String(challan.lotNo).replace(/^#/, '')}` : '' },
        { label: 'Panno', value: challan.panna },
        { label: 'Colour', value: challan.colour },
        { label: 'Fabric', value: challan.fabricName },
        { label: 'Vendor Challan', value: challan.vendorChallanNo || challan.partyChallan },
        { label: 'Delivery By', value: challan.deliveryBy }
      ].filter(f => isMeaningfulValue(f.value));

      for (let i = 0; i < rawMetaFields.length; i += 4) {
        const rowSlice = rawMetaFields.slice(i, i + 4);
        const colW = contentWidth / rowSlice.length;
        rowSlice.forEach((f, idx) => {
          renderField(f.label, f.value, ML + idx * colW, currentGridY, colW, 34);
        });
        currentGridY += 34;
      }

      const dynTpSectionY = currentGridY + 10;
      const dynTpTableStartY = dynTpSectionY + 16;

      doc.fillColor(getColor('#0000ff', isColorPage)).fontSize(13).font('Helvetica-Bold')
        .text('TP Details', ML + 16, dynTpSectionY, { lineBreak: false });

      for (let c = 0; c < tpColsCount; c++) {
        const x = ML + c * tpColWidth;
        doc.rect(x, dynTpTableStartY, tpColWidth, tableHeaderHeight).fill(pageTintBg);
        doc.strokeColor(getColor('#0000ff', isColorPage)).lineWidth(0.5).rect(x, dynTpTableStartY, tpColWidth, tableHeaderHeight).stroke();
        
        doc.fillColor(isColorPage ? '#ffffff' : '#000000').fontSize(12).font('Helvetica-Bold')
          .text('TP NO.', x, dynTpTableStartY + 7, { width: tpColWidth * 0.35, align: 'center' });
        doc.text('METRES', x + tpColWidth * 0.35, dynTpTableStartY + 7, { width: tpColWidth * 0.65, align: 'center' });
      }

      if (activeCount === 0) {
        const x = ML;
        const y = dynTpTableStartY + tableHeaderHeight;
        doc.strokeColor(getColor('#0000ff', isColorPage)).lineWidth(0.5).rect(x, y, contentWidth, tpRowHeight).stroke();
        doc.fillColor(getColor('#0000ff', isColorPage)).fontSize(12.5).font('Helvetica-Oblique')
          .text('No active TP details entered.', x, y + 7, { width: contentWidth, align: 'center' });
      } else {
        for (let i = 0; i < activeCount; i++) {
          const tp = activeTps[i];
          const colIndex = Math.floor(i / rowsPerCol);
          const rowIndex = i % rowsPerCol;

          const x = ML + colIndex * tpColWidth;
          const y = dynTpTableStartY + tableHeaderHeight + rowIndex * tpRowHeight;

          doc.strokeColor(getColor('#0000ff', isColorPage)).lineWidth(0.5).rect(x, y, tpColWidth, tpRowHeight).stroke();

          const cleanJobNo = tp.jobNo ? String(tp.jobNo).replace(/^#?JOB\s*NO\.?\s*[-:]?\s*/i, '') : '';
          const hasMultiJobs = foundJobCards.length > 1;
          const val = (hasMultiJobs && cleanJobNo)
            ? `${parseFloat(tp.tpMeter).toFixed(2)}m (J#${cleanJobNo})`
            : `${parseFloat(tp.tpMeter).toFixed(2)} mtr`;
          const meterFontSize = (hasMultiJobs && cleanJobNo) ? 10.5 : 13;

          doc.fillColor(getColor('#0000ff', isColorPage)).fontSize(12.5).font('Helvetica-Bold')
            .text(String(tp.tpNo || (i + 1)), x, y + 7, { width: tpColWidth * 0.35, align: 'center' });
          
          doc.fillColor(getColor('#0f172a', isColorPage)).fontSize(meterFontSize).font('Helvetica')
            .text(val, x + tpColWidth * 0.35, y + 7, { width: tpColWidth * 0.65, align: 'center' });
        }
      }

      const summaryStartY = dynTpTableStartY + tableHeaderHeight + (activeCount > 0 ? rowsPerCol * tpRowHeight : tpRowHeight) + 15;
      const summaryColWidth2 = contentWidth / 2;

      doc.strokeColor(getColor('#0000ff', isColorPage)).lineWidth(0.5).rect(ML, summaryStartY, summaryColWidth2, 48).stroke();
      doc.fillColor(getColor('#0000ff', isColorPage)).fontSize(11.5).font('Helvetica-Bold')
        .text('TOTAL CHALLAN TP', ML, summaryStartY + 8, { width: summaryColWidth2, align: 'center' });
      doc.fillColor(getColor('#dc2626', isColorPage)).fontSize(17).font('Helvetica-Bold')
        .text(String(challan.totalTp || 0), ML, summaryStartY + 23, { width: summaryColWidth2, align: 'center' });

      doc.strokeColor(getColor('#0000ff', isColorPage)).lineWidth(0.5).rect(ML + summaryColWidth2, summaryStartY, summaryColWidth2, 48).stroke();
      doc.fillColor(getColor('#0000ff', isColorPage)).fontSize(11.5).font('Helvetica-Bold')
        .text('TOTAL CHALLAN METRES', ML + summaryColWidth2, summaryStartY + 8, { width: summaryColWidth2, align: 'center' });
      doc.fillColor(getColor('#10b981', isColorPage)).fontSize(17).font('Helvetica-Bold')
        .text(`${parseFloat(challan.totalMtr || 0).toFixed(2)} mtr`, ML + summaryColWidth2, summaryStartY + 23, { width: summaryColWidth2, align: 'center' });

      let notesEndY = summaryStartY + 48;

      if (hasNotes || hasPcs) {
        const notesY = summaryStartY + 60;
        notesEndY = notesY + 42;
        doc.strokeColor(getColor('#0000ff', isColorPage)).lineWidth(0.5).rect(ML, notesY, contentWidth, 42).stroke();
        doc.fillColor(getColor('#0000ff', isColorPage)).fontSize(11.5).font('Helvetica-Bold')
          .text('NOTES / REMARKS', ML + 12, notesY + 6, { width: contentWidth - 24 });
        
        if (hasNotes && hasPcs) {
          doc.fillColor(getColor('#0f172a', isColorPage)).fontSize(11).font('Helvetica')
            .text(challan.notes, ML + 12, notesY + 18, { width: contentWidth - 24 });
          doc.fillColor(getColor('#475569', isColorPage)).fontSize(9).font('Helvetica-Bold')
            .text(`Expected Pcs: ${challan.pcs}`, ML + 12, notesY + 30, { width: contentWidth - 24 });
        } else if (hasNotes) {
          doc.fillColor(getColor('#0f172a', isColorPage)).fontSize(11.5).font('Helvetica')
            .text(challan.notes, ML + 12, notesY + 20, { width: contentWidth - 24 });
        } else if (hasPcs) {
          doc.fillColor(getColor('#475569', isColorPage)).fontSize(9.5).font('Helvetica-Bold')
            .text(`Expected Pcs: ${challan.pcs}`, ML + 12, notesY + 20, { width: contentWidth - 24 });
        }
      }

      const sigLineY = PH - MR - 45;

      // ── EMBED DESIGN IMAGE CONNECTED TO OUTER BOTTOM BORDER ──
      if (firstDesignImg && firstDesignImg.path) {
        const bottomBorderY = PH - MR; // 814 (Challan outer bottom border)
        const maxBoxH = bottomBorderY - notesEndY - 4;

        if (maxBoxH >= 30) {
          const imgBoxH = Math.min(105, Math.max(30, maxBoxH));
          const imgBoxW = Math.min(150, Math.round(imgBoxH * 1.45));
          const imgBoxX = ML + (contentWidth - imgBoxW) / 2;
          const imgBoxY = bottomBorderY - imgBoxH;

          // Draw image frame box
          doc.strokeColor(getColor('#0000ff', isColorPage)).lineWidth(0.5)
            .rect(imgBoxX, imgBoxY, imgBoxW, imgBoxH).stroke();

          try {
            doc.image(firstDesignImg.path, imgBoxX + 2, imgBoxY + 2, {
              fit: [imgBoxW - 4, imgBoxH - 4],
              align: 'center',
              valign: 'center'
            });
          } catch (e) {
            console.warn('Failed to embed design image at bottom border:', e.message);
          }
        }
      }
      
      doc.moveTo(ML + 30, sigLineY).lineTo(ML + 160, sigLineY).strokeColor(getColor('#0000ff', isColorPage)).lineWidth(0.5).stroke();
      doc.fillColor(getColor('#0000ff', isColorPage)).fontSize(12).font('Helvetica-Bold')
        .text('RECEIVER SIGNATURE', ML + 30, sigLineY + 5, { width: 130, align: 'center' });

      // Print creator name above Authorized Signature line
      if (creatorName) {
        doc.fillColor(getColor('#0000ff', isColorPage)).fontSize(11).font('Helvetica-Bold')
          .text(creatorName, PW - MR - 160, sigLineY - 16, { width: 130, align: 'center', lineBreak: false });
      }

      doc.moveTo(PW - MR - 160, sigLineY).lineTo(PW - MR - 30, sigLineY).strokeColor(getColor('#0000ff', isColorPage)).lineWidth(0.5).stroke();
      doc.fillColor(getColor('#0000ff', isColorPage)).fontSize(12).font('Helvetica-Bold')
        .text('AUTHORIZED SIGNATURE', PW - MR - 160, sigLineY + 5, { width: 130, align: 'center' });

      // Discreet internal footer code (DD:HH:MM from JobCard creation to Challan) — placed cleanly below outer border with bottom margin guard
      if (discreetRefCode) {
        const prevBottomMargin = doc.page.margins.bottom;
        doc.page.margins.bottom = 0;
        doc.fillColor('#64748b').fontSize(8).font('Helvetica-Bold')
          .text(discreetRefCode, ML, PH - MR + 5, { width: contentWidth, align: 'right', lineBreak: false });
        doc.page.margins.bottom = prevBottomMargin;
      }
    };

    renderPage(true);  // Page 1: Original Copy (100% Department Color)
    doc.addPage();
    renderPage(false); // Page 2: Duplicate Copy (50% Lighter Department Color)

    doc.end();
  } catch (err) {
    console.error('Error downloading challan PDF:', err);
    if (!res.headersSent) {
      res.status(500).json({ error: 'Internal Server Error' });
    }
  }
};

const downloadBulkChallansPdf = async (req, res) => {
  try {
    const PDFDocument = require('pdfkit');
    const path = require('path');
    const fs = require('fs');

    let ids = [];
    if (req.query.ids) {
      ids = String(req.query.ids).split(',').map(s => s.trim()).filter(Boolean);
    } else if (req.body && Array.isArray(req.body.ids)) {
      ids = req.body.ids;
    }

    if (ids.length === 0) {
      return res.status(400).send('No Fabric Challan IDs provided.');
    }

    const challans = await FabricChallan.find({ _id: { $in: ids } }).sort({ challanNo: 1, created_at: 1 }).lean();
    if (challans.length === 0) {
      return res.status(404).send('No matching Fabric Challans found.');
    }

    const doc = new PDFDocument({ margin: 28, size: 'A4', autoFirstPage: true });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="Combined_Fabric_Challans_${challans.length}_Items.pdf"`);
    doc.pipe(res);

    const PW = 595, PH = 842, ML = 45, MR = 28;
    const contentWidth = PW - ML - MR;
    const selectedLogoName = 'Logo.png';
    const logoPath = path.join(__dirname, selectedLogoName);

    const resolveImagePath = resolveChallanImageBuffer;

    for (let cIdx = 0; cIdx < challans.length; cIdx++) {
      const challan = challans[cIdx];
      if (cIdx > 0) doc.addPage({ margin: 28, size: 'A4' });

      let billTo = challan.billTo || '';
      let shipTo = challan.shipTo || '';
      if (!billTo || !shipTo) {
        if (challan.jobNo) {
          try {
            const job = await JobCard.findOne({ jobNo: challan.jobNo });
            if (job) {
              if (!billTo) billTo = job.billTo || '';
              if (!shipTo) shipTo = job.shipTo || '';
            }
          } catch (e) {}
        }
      }
      if (!billTo) billTo = '—';
      if (!shipTo) shipTo = '—';

      const formattedDate = challan.date ? new Date(challan.date).toLocaleDateString('en-IN', {
        day: '2-digit', month: '2-digit', year: 'numeric'
      }) : '—';

      const activeTps = (challan.tpDetails || []).filter(tp => tp.tpMeter != null && parseFloat(tp.tpMeter) > 0);
      const activeCount = activeTps.length;
      const tpColsCount = activeCount <= 10 ? 1 : activeCount <= 20 ? 2 : 3;
      const tpColWidth = contentWidth / tpColsCount;
      const rowsPerCol = Math.ceil(activeCount / tpColsCount);
      const tpRowHeight = rowsPerCol > 14 ? 18 : rowsPerCol > 11 ? 21 : 25;
      const tableHeaderHeight = 24;
      const tpSectionY = MR + 98 + 68 + 34 + 34 + 10;
      const tpTableStartY = tpSectionY + 16;

      let imageWidth = 0;
      let imageHeight = 0;
      let finalImgPath = await resolveImagePath(challan.imageUrl, challan.designNo);

      if (!finalImgPath && challan.jobNo) {
        try {
          const jobDoc = await JobCard.findOne({ jobNo: challan.jobNo }).select('imageUrl1 imageUrl2 proofing.artworkUrl designNo designName').lean();
          if (jobDoc) {
            const jobUrl = jobDoc.imageUrl1 || jobDoc.imageUrl2 || jobDoc.proofing?.artworkUrl;
            if (jobUrl) finalImgPath = await resolveImagePath(jobUrl, jobDoc.designNo || jobDoc.designName);
          }
        } catch (e) {}
      }

      if (!finalImgPath && challan.designNo) {
        try {
          const Design = require('../db/models/design.model');
          const cleanD = String(challan.designNo).trim().replace(/^ED-/i, '');
          const dDoc = await Design.findOne({
            $or: [
              { designName: { $regex: new RegExp(`^(ED-)?${cleanD.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') } },
              { designNo: { $regex: new RegExp(`^(ED-)?${cleanD.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') } }
            ]
          }).lean();
          if (dDoc && (dDoc.imageUrl || dDoc.imageUrl2)) {
            finalImgPath = await resolveImagePath(dDoc.imageUrl || dDoc.imageUrl2, challan.designNo);
          }
        } catch (e) {}
      }

      if (finalImgPath) {
        imageWidth = 145;
        const availableHeightFromTp = Math.max(160, tpTableStartY + tableHeaderHeight + (rowsPerCol * tpRowHeight) - (MR + 98));
        imageHeight = Math.min(185, availableHeightFromTp);
      }

      const partyDetailsWidth = contentWidth - imageWidth;

      const resolvedCompany = challan.companyEntity || 'Elite Digital Print';
      const {
        getCompanyBrandColor,
        tintColor,
        getDuplicateLighterColor,
        isMeaningfulValue
      } = require('../utils/departmentThemeHelper');
      const baseBrandColor = getCompanyBrandColor(resolvedCompany);
      const dupBrandColor = getDuplicateLighterColor(baseBrandColor);

      const renderBulkCopy = (isDuplicate = false) => {
        const BRAND = isDuplicate ? dupBrandColor : baseBrandColor;
        const BRAND_MID = isDuplicate ? tintColor(baseBrandColor, 0.45) : tintColor(baseBrandColor, 0.75);
        const BRAND_LIGHT = isDuplicate ? tintColor(baseBrandColor, 0.05) : tintColor(baseBrandColor, 0.08);
        const BORDER_COL = tintColor(BRAND, 0.30);
        const copyBadge = isDuplicate ? 'DUPLICATE FOR TRANSPORTER' : 'ORIGINAL FOR CONSIGNEE';

        doc.strokeColor(BORDER_COL).lineWidth(0.8).rect(MR, MR, contentWidth, PH - 2 * MR).stroke();

        const headerHeight = 98;
        doc.fillColor(BRAND_LIGHT).rect(MR, MR, contentWidth, headerHeight).fill();
        doc.strokeColor(BORDER_COL).lineWidth(0.8).rect(MR, MR, contentWidth, headerHeight).stroke();

        if (fs.existsSync(logoPath)) {
          doc.image(logoPath, MR + 14, MR + 14, { width: 140 });
        } else {
          doc.fillColor(BRAND).fontSize(20).font('Helvetica-Bold').text(resolvedCompany.toUpperCase(), MR + 14, MR + 22);
        }

        const isDigitalPrintChallan = String(challan.partyChallan || '').toUpperCase().startsWith('EDP-');
        doc.fillColor(BRAND).fontSize(15).font('Helvetica-Bold')
          .text(isDigitalPrintChallan ? 'DELIVERY CHALLAN' : 'FABRIC DELIVERY CHALLAN', MR + 160, MR + 14, { width: contentWidth - 174, align: 'right' });

        doc.fillColor(BRAND_MID).fontSize(8).font('Helvetica-Bold')
          .text(copyBadge, MR + 160, MR + 34, { width: contentWidth - 174, align: 'right' });

        if (isMeaningfulValue(challan.challanNo)) {
          doc.fillColor(BRAND).fontSize(12).font('Helvetica-Bold')
            .text(`Challan No: ${challan.challanNo}`, MR + 160, MR + 68, { width: contentWidth - 174, align: 'right' });
        }

        const partyY = MR + headerHeight;
        const detailsBoxHeight = 68;
        doc.strokeColor(BORDER_COL).lineWidth(0.8).rect(MR, partyY, partyDetailsWidth, detailsBoxHeight).stroke();

        const midPartyX = MR + partyDetailsWidth / 2;
        doc.strokeColor(BORDER_COL).lineWidth(0.8).moveTo(midPartyX, partyY).lineTo(midPartyX, partyY + detailsBoxHeight).stroke();

        doc.fillColor(BRAND).fontSize(8).font('Helvetica-Bold').text('BILL TO / PARTY NAME', MR + 10, partyY + 8);
        if (isMeaningfulValue(challan.partyName || billTo)) {
          doc.fillColor('#0f172a').fontSize(10).font('Helvetica-Bold').text(String(challan.partyName || billTo).toUpperCase(), MR + 10, partyY + 20, { width: partyDetailsWidth / 2 - 20 });
        }
        if (isMeaningfulValue(billTo) && billTo !== challan.partyName) {
          doc.fillColor('#475569').fontSize(8).font('Helvetica').text(`Bill To: ${billTo}`, MR + 10, partyY + 34, { width: partyDetailsWidth / 2 - 20 });
        }

        doc.fillColor(BRAND).fontSize(8).font('Helvetica-Bold').text('SHIP TO / DELIVERY LOCATION', midPartyX + 10, partyY + 8);
        if (isMeaningfulValue(shipTo)) {
          doc.fillColor('#0f172a').fontSize(9.5).font('Helvetica-Bold').text(String(shipTo).toUpperCase(), midPartyX + 10, partyY + 20, { width: partyDetailsWidth / 2 - 20 });
        }

        if (imageWidth > 0 && finalImgPath) {
          const imgX = MR + partyDetailsWidth;
          const imgBoxH = detailsBoxHeight + 34 + 34 + (tpSectionY + 16 + tableHeaderHeight + (rowsPerCol * tpRowHeight) - (MR + 98 + 68 + 34 + 34));
          const finalImgH = Math.max(160, imgBoxH);
          doc.strokeColor(BORDER_COL).lineWidth(0.8).rect(imgX, partyY, imageWidth, finalImgH).stroke();
          try {
            doc.image(finalImgPath, imgX + 5, partyY + 5, { width: imageWidth - 10, height: finalImgH - 10, fit: [imageWidth - 10, finalImgH - 10], align: 'center', valign: 'center' });
          } catch (e) {}
        }

        // Dynamic metadata rows (only populated fields)
        const dynMetaFields = [
          { label: 'DATE', value: formattedDate },
          { label: 'JOB NO.', value: challan.jobNo },
          { label: 'DESIGN NO.', value: challan.designNo },
          { label: 'FABRIC NAME', value: challan.fabricName },
          { label: 'COLOUR', value: challan.colour },
          { label: 'LOT NO.', value: challan.lotNo },
          { label: 'VENDOR CHALLAN', value: challan.partyChallan || challan.vendorChallanNo }
        ].filter(f => isMeaningfulValue(f.value));

        let dynMetaY = partyY + detailsBoxHeight;
        const metaRowHeight = 34;
        for (let i = 0; i < dynMetaFields.length; i += 4) {
          const rowSlice = dynMetaFields.slice(i, i + 4);
          const colW = partyDetailsWidth / rowSlice.length;
          doc.strokeColor(BORDER_COL).lineWidth(0.8).rect(MR, dynMetaY, partyDetailsWidth, metaRowHeight).stroke();
          rowSlice.forEach((f, idx) => {
            if (idx > 0) {
              doc.strokeColor(BORDER_COL).lineWidth(0.8).moveTo(MR + colW * idx, dynMetaY).lineTo(MR + colW * idx, dynMetaY + metaRowHeight).stroke();
            }
            doc.fillColor(BRAND_MID).fontSize(7.5).font('Helvetica-Bold').text(f.label, MR + colW * idx + 8, dynMetaY + 6);
            doc.fillColor('#0f172a').fontSize(9).font('Helvetica-Bold').text(String(f.value), MR + colW * idx + 8, dynMetaY + 17, { width: colW - 12 });
          });
          dynMetaY += metaRowHeight;
        }

        const dynTpSectionY = dynMetaY + 10;
        const dynTpTableStartY = dynTpSectionY + 16;

        doc.fillColor(BRAND).fontSize(9.5).font('Helvetica-Bold')
          .text('TAKE-OFF T.P. METER BREAKDOWN DETAILS', MR + 8, dynTpSectionY + 2);

        const fullWidthLimit = partyDetailsWidth;

        for (let col = 0; col < tpColsCount; col++) {
          const colStartX = MR + (col * (fullWidthLimit / tpColsCount));
          const currentColWidth = fullWidthLimit / tpColsCount;

          doc.fillColor(BRAND).rect(colStartX, dynTpTableStartY, currentColWidth, tableHeaderHeight).fill();
          doc.strokeColor(BRAND).lineWidth(0.8).rect(colStartX, dynTpTableStartY, currentColWidth, tableHeaderHeight).stroke();

          const subColW = currentColWidth / 2;
          doc.fillColor('#ffffff').fontSize(8.5).font('Helvetica-Bold')
            .text('T.P. NO.', colStartX + 6, dynTpTableStartY + 7, { width: subColW - 10, align: 'center' })
            .text('METER', colStartX + subColW + 6, dynTpTableStartY + 7, { width: subColW - 12, align: 'right' });

          for (let r = 0; r < rowsPerCol; r++) {
            const tpIndex = r + (col * rowsPerCol);
            const rowY = dynTpTableStartY + tableHeaderHeight + (r * tpRowHeight);

            const isEven = r % 2 === 0;
            doc.fillColor(isEven ? BRAND_LIGHT : '#ffffff').rect(colStartX, rowY, currentColWidth, tpRowHeight).fill();
            doc.strokeColor(BORDER_COL).lineWidth(0.5).rect(colStartX, rowY, currentColWidth, tpRowHeight).stroke();
            doc.strokeColor(BORDER_COL).lineWidth(0.5).moveTo(colStartX + subColW, rowY).lineTo(colStartX + subColW, rowY + tpRowHeight).stroke();

            if (tpIndex < activeCount) {
              const item = activeTps[tpIndex];
              const mtrVal = parseFloat(item.tpMeter) || 0;
              doc.fillColor('#1e293b').fontSize(8.5).font('Helvetica')
                .text(`T.P. ${tpIndex + 1}`, colStartX + 6, rowY + 5, { width: subColW - 10, align: 'center' });
              doc.fillColor('#0f172a').fontSize(8.5).font('Helvetica-Bold')
                .text(`${mtrVal.toFixed(1)} m`, colStartX + subColW + 6, rowY + 5, { width: subColW - 12, align: 'right' });
            }
          }
        }

        const tpTableHeight = tableHeaderHeight + (rowsPerCol * tpRowHeight);
        const summaryY = dynTpTableStartY + tpTableHeight + 10;
        const summaryHeight = 44;

        doc.fillColor(BRAND_LIGHT).rect(MR, summaryY, contentWidth, summaryHeight).fill();
        doc.strokeColor(BRAND).lineWidth(1).rect(MR, summaryY, contentWidth, summaryHeight).stroke();

        const hasDeliveryBy = isMeaningfulValue(challan.deliveryBy);
        const sumColCount = hasDeliveryBy ? 3 : 2;
        const sumColW = contentWidth / sumColCount;

        doc.fillColor(BRAND_MID).fontSize(8).font('Helvetica-Bold').text('TOTAL T.P. ROLLS', MR + 14, summaryY + 8);
        doc.fillColor(BRAND).fontSize(14).font('Helvetica-Bold').text(`${challan.totalTp || activeCount} ROLLS`, MR + 14, summaryY + 20);

        doc.fillColor(BRAND_MID).fontSize(8).font('Helvetica-Bold').text('TOTAL METERS', MR + sumColW + 14, summaryY + 8);
        doc.fillColor(BRAND).fontSize(14).font('Helvetica-Bold').text(`${(challan.totalMtr || 0).toLocaleString('en-IN')} METERS`, MR + sumColW + 14, summaryY + 20);

        if (hasDeliveryBy) {
          doc.fillColor(BRAND_MID).fontSize(8).font('Helvetica-Bold').text('DELIVERY BY / VEHICLE', MR + sumColW * 2 + 14, summaryY + 8);
          doc.fillColor('#1e293b').fontSize(11).font('Helvetica-Bold').text(String(challan.deliveryBy), MR + sumColW * 2 + 14, summaryY + 22);
        }

        const termsY = summaryY + summaryHeight + 12;
        const signY = termsY + 4;
        const signW = 160;
        const signX = MR + contentWidth - signW;

        doc.fillColor(BRAND).fontSize(8.5).font('Helvetica-Bold').text(`For ${resolvedCompany.toUpperCase()}`, signX, signY, { width: signW, align: 'center' });
        doc.strokeColor(BORDER_COL).lineWidth(0.6).moveTo(signX, signY + 36).lineTo(signX + signW, signY + 36).stroke();
        doc.fillColor('#64748b').fontSize(8).font('Helvetica').text('Authorised Signatory', signX, signY + 40, { width: signW, align: 'center' });
        if (bulkDiscreetRefCode) {
          doc.fillColor('#94a3b8').fontSize(7).font('Helvetica')
            .text(bulkDiscreetRefCode, MR, PH - MR - 12, { width: contentWidth, align: 'center', lineBreak: false });
        }
      };

      const bulkDiscreetRefCode = await buildDiscreetTurnaroundCode(challan);
      renderBulkCopy(false);
      if (req.query?.duplicate !== 'false') {
        doc.addPage({ margin: 28, size: 'A4' });
        renderBulkCopy(true);
      }
    }

    doc.end();
  } catch (err) {
    console.error('Error generating bulk Fabric Challan PDF:', err);
    if (!res.headersSent) res.status(500).send('Error generating bulk Fabric Challans PDF');
  }
};

const downloadChallanSummaryPdf = async (req, res) => {
  try {
    const PDFDocument = require('pdfkit');
    const { dateStart, dateEnd, search } = req.query;

    const filter = {};
    if (dateStart || dateEnd) {
      filter.date = {};
      if (dateStart) filter.date.$gte = new Date(dateStart);
      if (dateEnd) {
        const end = new Date(dateEnd);
        end.setHours(23, 59, 59, 999);
        filter.date.$lte = end;
      }
    }

    if (search) {
      const re = new RegExp(search, 'i');
      filter.$or = [
        { partyName: re },
        { fabricName: re },
        { jobNo: re },
        { designNo: re },
        { colour: re },
      ];
    }

    const challans = await FabricChallan.find(filter).sort({ challanNo: -1 }).lean();

    const cleanDateStart = dateStart ? dateStart.split('T')[0] : '';
    const cleanDateEnd = dateEnd ? dateEnd.split('T')[0] : '';

    const doc = new PDFDocument({ margin: 30, size: 'A4', bufferPages: true });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="Fabric_Challan_Report_${cleanDateStart || 'all'}_to_${cleanDateEnd || 'all'}.pdf"`);
    doc.pipe(res);

    const path = require('path');
    const fs = require('fs');
    const logoPath = path.join(__dirname, 'Logo.png');

    // Header section with Logo (image already includes brand name)
    if (fs.existsSync(logoPath)) {
      doc.image(logoPath, 30, 20, { width: 140 });
    }

    doc.fillColor('#000000').fontSize(14).font('Helvetica-Bold')
      .text('FABRIC CHALLAN SUMMARY REPORT', 190, 25, { width: 375, align: 'right' });

    let periodStr = 'Period: All Time';
    if (cleanDateStart && cleanDateEnd) periodStr = `Period: ${cleanDateStart} to ${cleanDateEnd}`;
    else if (cleanDateStart) periodStr = `Period: From ${cleanDateStart}`;
    else if (cleanDateEnd) periodStr = `Period: Until ${cleanDateEnd}`;

    doc.fillColor('#475569').fontSize(8.5).font('Helvetica')
      .text(periodStr, 190, 43, { width: 375, align: 'right' });
    doc.fillColor('#64748b').fontSize(8).font('Helvetica')
      .text(`Generated: ${new Date().toLocaleDateString('en-IN')}`, 190, 56, { width: 375, align: 'right' });

    doc.moveTo(30, 72).lineTo(565, 72).strokeColor('#ddd6fe').lineWidth(1.5).stroke();

    let y = 84;

    // Totals
    const totalChallans = challans.length;
    const totalMtr = challans.reduce((sum, c) => sum + (c.totalMtr || 0), 0);
    const totalTp = challans.reduce((sum, c) => sum + (c.totalTp || 0), 0);
    const totalPcs = challans.reduce((sum, c) => sum + (c.pcs || 0), 0);

    // KPI Cards with Light Purple background & Black numbers
    doc.rect(30, y, 125, 42).fill('#f5f3ff').stroke('#ddd6fe');
    doc.fillColor('#5b21b6').fontSize(7.5).font('Helvetica-Bold').text('TOTAL CHALLANS', 35, y + 7);
    doc.fillColor('#000000').fontSize(13).font('Helvetica-Bold').text(String(totalChallans), 35, y + 20);

    doc.rect(165, y, 125, 42).fill('#f5f3ff').stroke('#ddd6fe');
    doc.fillColor('#5b21b6').fontSize(7.5).font('Helvetica-Bold').text('TOTAL ROLLS / TPS', 170, y + 7);
    doc.fillColor('#000000').fontSize(13).font('Helvetica-Bold').text(String(totalTp), 170, y + 20);

    doc.rect(300, y, 135, 42).fill('#f5f3ff').stroke('#ddd6fe');
    doc.fillColor('#5b21b6').fontSize(7.5).font('Helvetica-Bold').text('TOTAL DISPATCHED (M)', 305, y + 7);
    doc.fillColor('#000000').fontSize(13).font('Helvetica-Bold').text(`${totalMtr.toLocaleString('en-IN')} m`, 305, y + 20);

    doc.rect(445, y, 120, 42).fill('#f5f3ff').stroke('#ddd6fe');
    doc.fillColor('#5b21b6').fontSize(7.5).font('Helvetica-Bold').text('EXPECTED PCS', 450, y + 7);
    doc.fillColor('#000000').fontSize(13).font('Helvetica-Bold').text(String(totalPcs), 450, y + 20);

    y += 52;

    const renderTableHeader = (currY) => {
      doc.rect(30, currY, 535, 20).fill('#ede9fe');
      doc.fillColor('#000000').fontSize(8).font('Helvetica-Bold');
      doc.text('CHALLAN NO.', 35, currY + 6);
      doc.text('DATE', 105, currY + 6);
      doc.text('PARTY NAME', 170, currY + 6);
      doc.text('FABRIC & PANNA', 260, currY + 6);
      doc.text('JOB & DESIGN', 370, currY + 6);
      doc.text('TPS', 465, currY + 6);
      doc.text('TOTAL MTR', 510, currY + 6);
    };

    doc.fillColor('#000000').fontSize(10).font('Helvetica-Bold').text('FABRIC CHALLANS MASTER LIST', 30, y);
    y += 14;

    renderTableHeader(y);
    y += 20;

    challans.forEach((c, i) => {
      if (y > 750) {
        doc.addPage();
        y = 30;
        renderTableHeader(y);
        y += 20;
      }
      const dt = c.date ? new Date(c.date).toLocaleDateString('en-IN', { day:'2-digit', month:'2-digit', year:'numeric' }) : '—';
      const fabStr = `${c.fabricName || '—'}${c.panna ? ' (' + c.panna + '")' : ''}`;
      const jobDesStr = `${c.jobNo || '—'} / ${c.designNo || '—'}`;

      doc.rect(30, y, 535, 18).fill(i % 2 === 0 ? '#fcfaff' : '#ffffff');
      doc.fillColor('#000000').fontSize(8).font('Helvetica');
      doc.text(`EDP-${c.challanNo}`, 35, y + 5);
      doc.text(dt, 105, y + 5);
      doc.text(c.partyName || '—', 170, y + 5, { width: 85, lineBreak: false });
      doc.text(fabStr, 260, y + 5, { width: 105, lineBreak: false });
      doc.text(jobDesStr, 370, y + 5, { width: 90, lineBreak: false });
      doc.text(String(c.totalTp || 0), 465, y + 5);
      doc.text(`${(c.totalMtr || 0).toLocaleString('en-IN')} m`, 510, y + 5);
      y += 18;
    });

    if (challans.length === 0) {
      doc.rect(30, y, 535, 25).fill('#fcfaff');
      doc.fillColor('#64748b').fontSize(9).font('Helvetica').text('No fabric challan records found for selected period.', 30, y + 7, { width: 535, align: 'center' });
    }

    const pages = doc.bufferedPageRange();
    for (let i = 0; i < pages.count; i++) {
      doc.switchToPage(i);
      doc.fillColor('#6b21a8').fontSize(8).font('Helvetica')
        .text(`Page ${i + 1} of ${pages.count} — Elite Digital Prints Fabric Challan Report`, 30, 795, { width: 535, align: 'center', lineBreak: false });
    }

    doc.end();
  } catch (err) {
    console.error('Error generating Fabric Challan PDF report:', err);
    if (!res.headersSent) res.status(500).json({ error: 'Internal Server Error' });
  }
};

// ── POST /fabric-challan/reconcile-outward ──────────────────────────────────
// Automatically audits and self-heals any challan missing fabricOutwardIds or outward transactions
const reconcileChallanOutwards = async (req, res) => {
  try {
    const allChallans = await FabricChallan.find().lean();
    let linkedCount = 0;
    let createdCount = 0;
    let jobsSynced = 0;

    for (const c of allChallans) {
      if (!c.fabricOutwardIds || c.fabricOutwardIds.length === 0) {
        const cNo = 'EDP-' + c.challanNo;
        const existingTxs = await FabricTransaction.find({ challanNo: cNo }).lean();

        if (existingTxs.length > 0) {
          const ids = existingTxs.map(t => t._id);
          await FabricChallan.findByIdAndUpdate(c._id, { $set: { fabricOutwardIds: ids } });
          linkedCount++;
        } else if (c.fabricName && c.totalMtr > 0) {
          // Calculate proportional wastage if available
          let challanProportionalWaste = 0;
          if (c.jobNo && c.totalMtr > 0) {
            try {
              const { totalFresh, totalWaste } = await getLinkedJobFusingMetrics(c.jobNo);
              if (totalWaste > 0) {
                const baseFresh = totalFresh > 0 ? totalFresh : c.totalMtr;
                const ratio = Math.min(1.0, c.totalMtr / baseFresh);
                challanProportionalWaste = parseFloat((ratio * totalWaste).toFixed(3));
              }
            } catch (wErr) {}
          }

          const rawLot = c.lotNo ? String(c.lotNo) : '';
          const subLots = rawLot.split(',').map(s => s.trim()).filter(Boolean);
          const createdTxIds = [];

          if (subLots.length > 1) {
            const splitMtr = c.totalMtr / subLots.length;
            const splitWaste = challanProportionalWaste / subLots.length;
            for (const sLot of subLots) {
              const lotNum = parseLotNo(sLot);
              const lotFinishedMtr = parseFloat((splitMtr + splitWaste).toFixed(3));
              const sPct = c.shortagePct != null ? c.shortagePct : 0;
              const rawMtr = computeRawMeters(lotFinishedMtr, sPct, c.shortageMtr, c.shortageMode);

              const outwardTx = new FabricTransaction({
                type: 'OUTWARD',
                fabricQuality: c.fabricName,
                panna: c.panna || '',
                lotNo: lotNum,
                qty: rawMtr,
                shortagePct: sPct,
                date: c.date || new Date(),
                jobNo: c.jobNo || '',
                partyName: c.partyName || '',
                billTo: c.billTo || c.partyName || '',
                challanNo: cNo,
                forceAllowNegative: true,
                notes: `Auto: ${cNo} | Lot #${sLot} | Dispatched=${splitMtr}m + ${sPct}% shortage = ${rawMtr}m raw`,
              });
              await outwardTx.save();
              createdTxIds.push(outwardTx._id);
            }
          } else {
            const lotNum = parseLotNo(rawLot);
            const lotFinishedMtr = parseFloat((c.totalMtr + challanProportionalWaste).toFixed(3));
            const sPct = c.shortagePct != null ? c.shortagePct : 0;
            const rawMtr = computeRawMeters(lotFinishedMtr, sPct, c.shortageMtr, c.shortageMode);

            const outwardTx = new FabricTransaction({
              type: 'OUTWARD',
              fabricQuality: c.fabricName,
              panna: c.panna || '',
              lotNo: lotNum,
              qty: rawMtr,
              shortagePct: sPct,
              date: c.date || new Date(),
              jobNo: c.jobNo || '',
              partyName: c.partyName || '',
              billTo: c.billTo || c.partyName || '',
              challanNo: cNo,
              forceAllowNegative: true,
              notes: `Auto: ${cNo} | Lot #${rawLot || 'N/A'} | Dispatched=${c.totalMtr}m + ${sPct}% shortage = ${rawMtr}m raw`,
            });
            await outwardTx.save();
            createdTxIds.push(outwardTx._id);
          }

          if (createdTxIds.length > 0) {
            await FabricChallan.findByIdAndUpdate(c._id, { 
              $set: { 
                fabricOutwardIds: createdTxIds,
                proportionalWasteMtr: challanProportionalWaste
              } 
            });
            createdCount++;
          }
        }
      }

      // Sync linked Job Card delivery totals
      if (c.jobNo) {
        await syncJobCardDeliveryTotals(c.jobNo);
        jobsSynced++;
      }
    }

    res.json({
      success: true,
      message: `Reconciliation complete: ${linkedCount} pre-existing outwards re-linked, ${createdCount} missing outwards created, ${jobsSynced} jobcards resynced.`,
      linkedCount,
      createdCount,
      jobsSynced
    });
  } catch (err) {
    console.error('Error reconciling challan outwards:', err);
    res.status(500).json({ success: false, error: err.message });
  }
};

module.exports = {
  createChallan,
  getChallans,
  getChallanById,
  updateChallan,
  deleteChallan,
  resetAllChallans,
  getNextChallanNo,
  getLotInfo,
  downloadChallanPdf,
  downloadBulkChallansPdf,
  downloadChallanSummaryPdf,
  allocateLotsForChallan,
  reconcileChallanOutwards,
  invalidateChallanListCache,
};

