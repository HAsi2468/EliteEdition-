/**
 * Job Card QR Code Parser & Stage Pipeline Resolver
 * Handles QR URLs (`https://erp.eliteedition.in/verify/jobcard/1042`), raw job numbers
 * (`JOB NO.- 1042`, `JC-1042`, `1042`), and ObjectIds, and determines the current
 * operational stage (Printing -> Fusing -> Dispatch Challan -> Completed).
 */

export function extractJobCardIdentifierFromScan(rawScan) {
  const raw = String(rawScan || '').trim();
  if (!raw) return '';

  // 1. URL containing /verify/jobcard/:id or /jobcard/:id
  const pathMatch = raw.match(/\/(?:verify\/jobcard|jobcard)\/([^/?#]+)/i);
  if (pathMatch && pathMatch[1]) {
    try {
      return decodeURIComponent(pathMatch[1]).trim();
    } catch {
      return pathMatch[1].trim();
    }
  }

  // 2. Query string param (?jobNo=... or ?qrJob=... or ?id=...)
  if (raw.includes('?') || raw.includes('=')) {
    try {
      const qs = raw.includes('?') ? raw.split('?')[1] : raw;
      const params = new URLSearchParams(qs);
      const qVal = params.get('qrJob') || params.get('qrScan') || params.get('jobNo') || params.get('jobcard') || params.get('id');
      if (qVal) return String(qVal).trim();
    } catch {
      // Fall through to raw cleanup
    }
  }

  // 3. Plain scanned job number or ObjectId
  return raw;
}

export function normalizeJobNumberCompare(val) {
  return String(val || '')
    .trim()
    .replace(/^#/, '')
    .replace(/^JC-/i, '')
    .replace(/^JOB\s*NO\.?\s*[-:]?\s*/i, '')
    .trim()
    .toUpperCase();
}

export function findJobCardByScan(cards = [], identifier = '') {
  const cleanId = extractJobCardIdentifierFromScan(identifier);
  if (!cleanId || !Array.isArray(cards) || cards.length === 0) return null;

  const normTarget = normalizeJobNumberCompare(cleanId);
  const exactRaw = cleanId.toUpperCase();

  return (
    cards.find((c) => String(c?._id || c?.id || '') === cleanId) ||
    cards.find((c) => String(c?.jobNo || '').trim().toUpperCase() === exactRaw) ||
    cards.find((c) => normalizeJobNumberCompare(c?.jobNo) === normTarget) ||
    null
  );
}

const parseNum = (val) => {
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
  const m = String(val || '0').match(/[\d.]+/);
  return m ? parseFloat(m[0]) || 0 : 0;
};

export function resolveJobCardStageInfo(card) {
  if (!card) return null;

  const targetMtr = parseNum(card.totalMtr || card.consumption);
  const printedMtr = parseNum(card.printMtr);
  const remainingPrintMtr = targetMtr > 0 ? Math.max(0, Number((targetMtr - printedMtr).toFixed(2))) : 0;

  const fusedMtr = parseNum(card.fusingMtr || card.totalFabricUsedMtr);
  const freshMtr = parseNum(card.freshMtr);
  const effectiveFused = fusedMtr > 0 ? fusedMtr : freshMtr;
  const fusingBaseline = printedMtr > 0 ? printedMtr : targetMtr;
  const remainingFusingMtr = fusingBaseline > 0 ? Math.max(0, Number((fusingBaseline - effectiveFused).toFixed(2))) : 0;

  const deliveredMtr = parseNum(card.deliveredMtr || card.deliveryMtr);
  const dispatchBaseline = freshMtr > 0 ? freshMtr : effectiveFused;
  const remainingDispatchMtr = dispatchBaseline > 0 ? Math.max(0, Number((dispatchBaseline - deliveredMtr).toFixed(2))) : 0;

  const pStatus = String(card.printStatus || 'Printing Pending');
  const fStatus = String(card.fusingStatus || 'Fusing Pending');
  const dStatus = String(card.deliveryStatus || 'Delivery Pending');

  const isPrintDone = pStatus === 'Printing Done' || (targetMtr > 0 && printedMtr >= targetMtr - 1.0);
  const isFusingDone = fStatus === 'Fusing Done' || (fusingBaseline > 0 && effectiveFused >= fusingBaseline - 1.0 && effectiveFused > 0);
  const isDeliveryDone = dStatus === 'Delivery Done' || (dispatchBaseline > 0 && deliveredMtr >= dispatchBaseline - 0.5 && deliveredMtr > 0);

  let stageKey = 'printing';
  let stageLabel = printedMtr > 0 ? 'Printing In Progress' : 'Ready for Printing';
  let nextActionLabel = printedMtr > 0 ? `Log Remaining Printing (${remainingPrintMtr} m)` : `Start Printing Log (${targetMtr} m)`;
  let nextTab = 'jobcards_printing_log';
  let nextModuleKey = 'printing_log';
  let nextBadgeColor = '#0284c7';

  if (isPrintDone && !isFusingDone) {
    stageKey = 'fusing';
    stageLabel = effectiveFused > 0 ? 'Fusing In Progress' : 'Ready for Fusing';
    nextActionLabel = effectiveFused > 0
      ? `Log Remaining Fusing (${remainingFusingMtr} m)`
      : `Enter Fusing Data (${(printedMtr || targetMtr).toFixed(1)} m printed)`;
    nextTab = 'jobcards_fusing_log';
    nextModuleKey = 'fusing_log';
    nextBadgeColor = '#f59e0b';
  } else if (isPrintDone && isFusingDone && !isDeliveryDone) {
    stageKey = 'challan';
    stageLabel = deliveredMtr > 0 ? 'Dispatch In Progress' : 'Ready for Challan Dispatch';
    nextActionLabel = `Create Delivery Challan (${(remainingDispatchMtr || freshMtr).toFixed(1)} m fresh)`;
    nextTab = 'jobcards_fabric';
    nextModuleKey = 'fabric';
    nextBadgeColor = '#10b981';
  } else if (isPrintDone && isFusingDone && isDeliveryDone) {
    stageKey = 'completed';
    stageLabel = 'All Stages Completed';
    nextActionLabel = 'View Job Card in Tracking';
    nextTab = 'jobcards_tracking';
    nextModuleKey = 'jobcards_tracking';
    nextBadgeColor = '#22c55e';
  }

  const pipeline = [
    {
      id: 'printing',
      label: 'Printing',
      state: isPrintDone ? 'done' : printedMtr > 0 ? 'active' : 'pending',
      detail: isPrintDone
        ? `${printedMtr.toFixed(1)} m Done`
        : printedMtr > 0
          ? `${printedMtr.toFixed(1)} / ${targetMtr.toFixed(1)} m`
          : `0 / ${targetMtr.toFixed(1)} m`,
    },
    {
      id: 'fusing',
      label: 'Fusing',
      state: isFusingDone ? 'done' : effectiveFused > 0 || isPrintDone ? 'active' : 'pending',
      detail: isFusingDone
        ? `${freshMtr.toFixed(1)} m Fresh`
        : effectiveFused > 0
          ? `${effectiveFused.toFixed(1)} / ${fusingBaseline.toFixed(1)} m`
          : isPrintDone
            ? 'Ready Now'
            : 'Waiting Print',
    },
    {
      id: 'challan',
      label: 'Dispatch',
      state: isDeliveryDone ? 'done' : deliveredMtr > 0 || isFusingDone ? 'active' : 'pending',
      detail: isDeliveryDone
        ? `${deliveredMtr.toFixed(1)} m Sent`
        : deliveredMtr > 0
          ? `${deliveredMtr.toFixed(1)} / ${dispatchBaseline.toFixed(1)} m`
          : isFusingDone
            ? `${freshMtr.toFixed(1)} m Ready`
            : 'Waiting Fusing',
    },
  ];

  return {
    stageKey,
    stageLabel,
    nextActionLabel,
    nextTab,
    nextModuleKey,
    nextBadgeColor,
    targetMtr,
    printedMtr,
    remainingPrintMtr,
    fusedMtr: effectiveFused,
    freshMtr,
    remainingFusingMtr,
    deliveredMtr,
    remainingDispatchMtr,
    isPrintDone,
    isFusingDone,
    isDeliveryDone,
    pipeline,
  };
}
