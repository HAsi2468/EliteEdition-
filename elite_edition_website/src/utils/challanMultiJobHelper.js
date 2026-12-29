/**
 * Shared helpers for multi-JobCard Delivery Challan token parsing, clean UI labels,
 * TP row job resolution, and per-job allocation tracking.
 */

export const TP_JOB_AUTO_SPLIT = '__split__';

export function stripJobPrefix(val) {
  return String(val || '')
    .trim()
    .replace(/^#?JOB\s*NO\.?\s*[-:]?\s*/i, '')
    .trim();
}

/**
 * Splits a multi-job string like "JOB NO.- 3698,3702,3700" or "JOB NO.- 3698, JOB NO.- 3702"
 * into clean job identifier tokens ["3698", "3702", "3700"] without breaking on spaces
 * inside "JOB NO.- ".
 */
export function parseJobNoTokens(jobNoStr) {
  if (!jobNoStr) return [];
  const rawParts = String(jobNoStr)
    .split(/[,/&]+/)
    .map((part) => stripJobPrefix(part))
    .filter(Boolean);

  const tokens = [];
  const seen = new Set();

  for (const part of rawParts) {
    // Handle space-separated job numbers (e.g. "3698 3702") while ignoring stray label words
    const subParts = part.includes(' ')
      ? part.split(/\s+/).map((s) => stripJobPrefix(s)).filter(Boolean)
      : [part];

    for (const sp of subParts) {
      if (/^(?:job|no\.?|-|:|#)$/i.test(sp)) continue;
      const key = sp.toUpperCase();
      if (!seen.has(key)) {
        seen.add(key);
        tokens.push(sp);
      }
    }
  }

  return tokens;
}

export function extractJobDigits(jobNoStr) {
  const clean = stripJobPrefix(jobNoStr);
  const m = clean.match(/\d+/);
  return m ? m[0] : '';
}

export function formatJobShortLabel(jobNo, designNo = '', availMtr = null) {
  const digits = extractJobDigits(jobNo);
  const shortNo = digits ? `#${digits}` : `#${stripJobPrefix(jobNo)}`;
  const dClean = String(designNo || '').trim();
  const base = dClean ? `${shortNo} · ${dClean}` : shortNo;
  if (availMtr != null && Number.isFinite(Number(availMtr))) {
    return `${base} (${Number(availMtr).toFixed(1)}m)`;
  }
  return base;
}

export function jobsMatch(jobNoA, jobNoB) {
  const aClean = stripJobPrefix(jobNoA).toUpperCase();
  const bClean = stripJobPrefix(jobNoB).toUpperCase();
  if (!aClean || !bClean) return false;
  if (aClean === bClean) return true;
  const aDigits = extractJobDigits(aClean);
  const bDigits = extractJobDigits(bClean);
  return Boolean(aDigits && bDigits && aDigits === bDigits);
}

/**
 * Resolves the UI <select> value and save payload `jobNo` consistently
 * so what is shown in the dropdown always matches what gets saved.
 */
export function resolveTpRowSelectValue(rowJobNo, selectedJobs = []) {
  if (rowJobNo === TP_JOB_AUTO_SPLIT) return TP_JOB_AUTO_SPLIT;
  if (rowJobNo && selectedJobs.length > 0) {
    const matched = selectedJobs.find((j) => jobsMatch(j.jobNo, rowJobNo));
    if (matched) return matched.jobNo;
  }
  if (rowJobNo) return rowJobNo;
  if (selectedJobs.length > 0) return selectedJobs[0].jobNo;
  return '';
}

export function resolveTpRowPayloadJobNo(rowJobNo, selectedJobs = []) {
  const val = resolveTpRowSelectValue(rowJobNo, selectedJobs);
  if (val === TP_JOB_AUTO_SPLIT) return '';
  return val;
}

/**
 * Computes per-job fresh, prior delivered, current challan assignment, and pending balance.
 */
export function computeMultiJobAllocations(selectedJobs = [], tpDetails = [], editingChallan = null) {
  if (!Array.isArray(selectedJobs) || selectedJobs.length === 0) return [];

  const activeTps = Array.isArray(tpDetails) ? tpDetails : [];
  const editPrevTps = Array.isArray(editingChallan?.tpDetails) ? editingChallan.tpDetails : [];
  const editTotalMtr = editingChallan
    ? (parseFloat(editingChallan.totalMtr) || parseFloat(editingChallan.pcs) || 0)
    : 0;

  // Estimate each job's previous contribution inside editingChallan so it isn't double-counted
  const rawPrevShareByJob = new Map();
  let totalTaggedPrev = 0;
  selectedJobs.forEach((sj) => {
    const matchedPrev = editPrevTps.filter((tp) => tp?.jobNo && jobsMatch(tp.jobNo, sj.jobNo));
    const sum = matchedPrev.reduce((s, tp) => s + (parseFloat(tp.tpMeter) || 0), 0);
    if (sum > 0) {
      rawPrevShareByJob.set(sj.jobNo, sum);
      totalTaggedPrev += sum;
    }
  });

  const untaggedPrev = Math.max(0, editTotalMtr - totalTaggedPrev);
  const untaggedJobs = selectedJobs.filter((sj) => !rawPrevShareByJob.has(sj.jobNo));
  const untaggedCapTotal = untaggedJobs.reduce((s, sj) => {
    const fresh = parseFloat(sj.matched?.freshMtr || sj.matched?.fusingMtr || 0);
    const target = parseFloat(String(sj.matched?.totalMtr || 0).replace(/[^\d.]/g, '')) || 0;
    return s + (fresh > 0 ? fresh : target);
  }, 0);

  // Tally explicit vs auto-split meters in current form tpDetails
  const formTaggedByJob = new Map();
  let formAutoSplitMtr = 0;

  activeTps.forEach((tp) => {
    const m = parseFloat(tp?.tpMeter) || 0;
    if (m <= 0) return;
    const resolved = resolveTpRowSelectValue(tp?.jobNo, selectedJobs);
    if (resolved === TP_JOB_AUTO_SPLIT || !resolved) {
      formAutoSplitMtr += m;
    } else {
      const targetJob = selectedJobs.find((sj) => jobsMatch(sj.jobNo, resolved));
      if (targetJob) {
        formTaggedByJob.set(targetJob.jobNo, (formTaggedByJob.get(targetJob.jobNo) || 0) + m);
      }
    }
  });

  const baseCaps = selectedJobs.map((sj) => {
    const fresh = parseFloat(sj.matched?.freshMtr || 0);
    const fused = parseFloat(sj.matched?.fusingMtr || 0);
    const target = parseFloat(String(sj.matched?.totalMtr || 0).replace(/[^\d.]/g, '')) || 0;
    return fresh > 0 ? fresh : (fused > 0 ? fused : target);
  });
  const unTaggedFormJobs = selectedJobs.filter((sj) => !formTaggedByJob.has(sj.jobNo));
  const splitRecipients = unTaggedFormJobs.length > 0 ? unTaggedFormJobs : selectedJobs;
  const splitCapTotal = splitRecipients.reduce((s, sj) => {
    const idx = selectedJobs.indexOf(sj);
    return s + (baseCaps[idx] || 0);
  }, 0);

  return selectedJobs.map((sj, idx) => {
    const freshMtr = parseFloat(sj.matched?.freshMtr || 0) || parseFloat(sj.matched?.fusingMtr || 0) || 0;
    const totalDeliveredDb = parseFloat(sj.matched?.deliveredMtr || 0);

    let prevFromThisEdit = rawPrevShareByJob.get(sj.jobNo) || 0;
    if (!rawPrevShareByJob.has(sj.jobNo) && untaggedPrev > 0 && untaggedJobs.length > 0) {
      if (untaggedCapTotal > 0) {
        prevFromThisEdit = (baseCaps[idx] / untaggedCapTotal) * untaggedPrev;
      } else {
        prevFromThisEdit = untaggedPrev / untaggedJobs.length;
      }
    }

    const priorDeliveredMtr = Math.max(0, totalDeliveredDb - prevFromThisEdit);
    const availableMtr = Math.max(0, freshMtr - priorDeliveredMtr);

    let assignedMtr = formTaggedByJob.get(sj.jobNo) || 0;
    if (formAutoSplitMtr > 0 && splitRecipients.some((r) => r.jobNo === sj.jobNo)) {
      if (splitCapTotal > 0) {
        assignedMtr += (baseCaps[idx] / splitCapTotal) * formAutoSplitMtr;
      } else {
        assignedMtr += formAutoSplitMtr / splitRecipients.length;
      }
    }

    const remainingAfterThis = availableMtr - assignedMtr;

    return {
      ...sj,
      shortLabel: formatJobShortLabel(sj.jobNo, sj.designNo),
      freshMtr,
      priorDeliveredMtr,
      availableMtr,
      assignedMtr: Number(assignedMtr.toFixed(2)),
      remainingMtr: Number(remainingAfterThis.toFixed(2)),
      isOver: freshMtr > 0 && assignedMtr > availableMtr + 2.0,
      isComplete: availableMtr > 0 && assignedMtr >= availableMtr - 1.0,
    };
  });
}
