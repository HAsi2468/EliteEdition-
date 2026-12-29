/**
 * Backend shared multi-JobCard challan parser and proportional TP delivery allocator.
 * Eliminates naive `totalMtr / N` equal splits when a multi-job challan has mixed or untagged TPs.
 */

function stripJobPrefix(val) {
  return String(val || '')
    .trim()
    .replace(/^#?JOB\s*NO\.?\s*[-:]?\s*/i, '')
    .trim();
}

function extractJobDigits(val) {
  const clean = stripJobPrefix(val);
  const m = clean.match(/\d+/);
  return m ? m[0] : '';
}

function parseJobNoTokens(jobNoStr) {
  if (!jobNoStr) return [];
  const rawParts = String(jobNoStr)
    .split(/[,/&]+/)
    .map((part) => stripJobPrefix(part))
    .filter(Boolean);

  const tokens = [];
  const seen = new Set();

  for (const part of rawParts) {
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

function jobsMatch(jobNoA, jobNoB) {
  const aClean = stripJobPrefix(jobNoA).toUpperCase();
  const bClean = stripJobPrefix(jobNoB).toUpperCase();
  if (!aClean || !bClean) return false;
  if (aClean === bClean) return true;
  const aDigits = extractJobDigits(aClean);
  const bDigits = extractJobDigits(bClean);
  return Boolean(aDigits && bDigits && aDigits === bDigits);
}

function getJobCardBenchmarkMtr(jCard) {
  if (!jCard) return 0;
  const fresh = parseFloat(String(jCard.freshMtr || 0).replace(/[^\d.]/g, '')) || 0;
  if (fresh > 0) return fresh;
  const fused = parseFloat(String(jCard.fusingMtr || 0).replace(/[^\d.]/g, '')) || 0;
  if (fused > 0) return fused;
  return parseFloat(String(jCard.totalMtr || jCard.consumption || 0).replace(/[^\d.]/g, '')) || 0;
}

/**
 * Computes exact meters delivered for `targetJobNo` from a single `FabricChallan`.
 *
 * Rules for multi-job challans:
 * 1. TPs explicitly tagged with `tp.jobNo` give their exact `tpMeter` sum to their matching job.
 * 2. Any remaining untagged `totalMtr` in the challan (`unassignedMtr`) is distributed among jobs
 *    in the challan that had no explicit TP tags (or all jobs if zero TPs were tagged)
 *    proportionally to each job's benchmark meters (`freshMtr` / `fusingMtr` / `totalMtr`).
 * 3. Falls back to equal division only if benchmark capacities are all 0.
 *
 * @param {Object} challan - FabricChallan document
 * @param {string} targetJobNo - Target JobCard.jobNo being synced
 * @param {Map<string, number>|Object} [jobCapacityByToken={}] - Optional capacity map keyed by normalized job token / digits
 */
function computeChallanContributionForJob(challan, targetJobNo, jobCapacityByToken = {}) {
  if (!challan || !targetJobNo) return 0;
  const chTotalMtr = Number(challan.totalMtr) || 0;
  const tps = Array.isArray(challan.tpDetails) ? challan.tpDetails : [];
  const headerTokens = parseJobNoTokens(challan.jobNo || '');

  // Merge any TP-level job numbers that weren't listed in header (failsafe)
  const allTokens = [...headerTokens];
  tps.forEach((tp) => {
    if (tp?.jobNo) {
      parseJobNoTokens(tp.jobNo).forEach((t) => {
        if (!allTokens.some((existing) => jobsMatch(existing, t))) {
          allTokens.push(t);
        }
      });
    }
  });

  if (allTokens.length <= 1) {
    // Single-job challan (or target is only linked job)
    const isLinked = allTokens.length === 0 || jobsMatch(allTokens[0], targetJobNo);
    return isLinked ? chTotalMtr : 0;
  }

  // Group tagged TP meters by normalized token in allTokens
  const taggedByIdx = new Array(allTokens.length).fill(0);
  const hasTaggedByIdx = new Array(allTokens.length).fill(false);
  let targetIdx = allTokens.findIndex((tok) => jobsMatch(tok, targetJobNo));
  if (targetIdx < 0) return 0;

  let totalTaggedMtr = 0;
  for (const tp of tps) {
    const tpMtr = parseFloat(tp.tpMeter) || ((parseFloat(tp.freshMtr) || 0) + (parseFloat(tp.westMtr) || 0)) || 0;
    if (tpMtr <= 0 || !tp.jobNo) continue;
    const matchIdx = allTokens.findIndex((tok) => jobsMatch(tok, tp.jobNo));
    if (matchIdx >= 0) {
      taggedByIdx[matchIdx] += tpMtr;
      hasTaggedByIdx[matchIdx] = true;
      totalTaggedMtr += tpMtr;
    }
  }

  const taggedShare = taggedByIdx[targetIdx];
  const unassignedMtr = Math.max(0, chTotalMtr - totalTaggedMtr);

  if (unassignedMtr <= 0.001) {
    return Number(taggedShare.toFixed(3));
  }

  // If this job already has explicit TPs tagged AND there are untagged jobs, give unassigned meters to the untagged jobs first
  const untaggedIndices = allTokens
    .map((_, idx) => idx)
    .filter((idx) => !hasTaggedByIdx[idx]);

  const recipientIndices = untaggedIndices.length > 0 ? untaggedIndices : allTokens.map((_, idx) => idx);
  if (!recipientIndices.includes(targetIdx)) {
    return Number(taggedShare.toFixed(3));
  }

  const getCap = (tok) => {
    if (!jobCapacityByToken) return 0;
    const clean = stripJobPrefix(tok).toUpperCase();
    const digits = extractJobDigits(tok);
    if (jobCapacityByToken instanceof Map) {
      for (const [k, v] of jobCapacityByToken.entries()) {
        if (jobsMatch(k, tok)) return Number(v) || 0;
      }
      return 0;
    }
    if (jobCapacityByToken[tok] != null) return Number(jobCapacityByToken[tok]) || 0;
    if (jobCapacityByToken[clean] != null) return Number(jobCapacityByToken[clean]) || 0;
    if (digits && jobCapacityByToken[digits] != null) return Number(jobCapacityByToken[digits]) || 0;
    for (const [k, v] of Object.entries(jobCapacityByToken)) {
      if (jobsMatch(k, tok)) return Number(v) || 0;
    }
    return 0;
  };

  const recipientCaps = recipientIndices.map((idx) => getCap(allTokens[idx]));
  const totalRecipientCap = recipientCaps.reduce((s, c) => s + c, 0);

  let unassignedShare = 0;
  if (totalRecipientCap > 0) {
    const targetCap = getCap(allTokens[targetIdx]);
    unassignedShare = (targetCap / totalRecipientCap) * unassignedMtr;
  } else {
    unassignedShare = unassignedMtr / recipientIndices.length;
  }

  return Number((taggedShare + unassignedShare).toFixed(3));
}

module.exports = {
  stripJobPrefix,
  extractJobDigits,
  parseJobNoTokens,
  jobsMatch,
  getJobCardBenchmarkMtr,
  computeChallanContributionForJob,
};
