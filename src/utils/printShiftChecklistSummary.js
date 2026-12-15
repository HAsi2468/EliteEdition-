function formatToggle(val, onText = 'ON', offText = 'OFF') {
  return val ? `✅ ${onText}` : `⬜ ${offText}`;
}

function formatStockVal(v) {
  const s = String(v ?? '').trim();
  return s || '-';
}

function formatProductionList(rows = []) {
  if (!Array.isArray(rows) || rows.length === 0) return 'None';
  return rows
    .map((r) => `#${r.jobNo}${r.pass ? ` (${r.pass})` : ''}: ${Number(r.totalMtr || 0).toFixed(1)}m`)
    .join(', ');
}

/**
 * Formats a PrintShiftChecklist document into a complete WhatsApp-style
 * group chat report covering power, utilities, electricity kWh, machine checks,
 * paper/ink/consumables stock, job-wise production, cleaning, and notes.
 */
function buildShiftChecklistChatSummary(doc, actionLabel = 'SHIFT REPORT') {
  const gElec = doc.electricity?.grando || {};
  const pElec = doc.electricity?.printdot || {};
  const gUnits = Number(gElec.unitsUsed || 0);
  const pUnits = Number(pElec.unitsUsed || 0);
  const m1 = doc.machine1Power || {};
  const m2 = doc.machine2Power || {};
  const util = doc.utilities || {};
  const grando = doc.grandoChecks || {};
  const pd = doc.printdotChecks || {};
  const inkLock = pd.inkLock || {};
  const lockColors = ['c', 'm', 'y', 'k'].map((ch) => `${ch.toUpperCase()}:${inkLock[ch] ? 'ON' : 'OFF'}`).join(' ');
  const paper = doc.stocks?.paper || {};
  const cons = doc.stocks?.consumables || {};
  const gInk = doc.stocks?.ink?.grando || {};
  const pInk = doc.stocks?.ink?.printdot || {};
  const prod = doc.production || {};
  const clean = doc.cleaning || {};

  const paperLines = ['58', '56', '44', '38'].map((w) => {
    const row = paper[w] || {};
    return `   • ${w}": A++: ${formatStockVal(row.aPlusPlus)} | A+: ${formatStockVal(row.aPlus)} | A: ${formatStockVal(row.a)}`;
  });

  const lines = [
    `📋 **DIGITAL PRINTING ${String(doc.shift || '').toUpperCase()} SHIFT CHECKLIST — ${actionLabel}**`,
    `📅 ${doc.date} (${doc.dayOfWeek || ''}) · 👷 ${doc.operatorName || 'Operator'} · ⏰ Start: ${doc.startTime || '--:--'} | End: ${doc.endTime || '--:--'}`,
    '',
    `🔌 **Main Switch & Utilities:**`,
    `   • GRANDO Main: ${formatToggle(doc.mainSwitch?.grando)} | UPS:${m1.ups ? '✅' : '⬜'} H1:${m1.h1 ? '✅' : '⬜'} H2:${m1.h2 ? '✅' : '⬜'}`,
    `   • PRINTDOT Main: ${formatToggle(doc.mainSwitch?.printdot)} | UPS:${m2.ups ? '✅' : '⬜'} H1:${m2.h1 ? '✅' : '⬜'} H2:${m2.h2 ? '✅' : '⬜'}`,
    `   • Plant: Compressor:${util.airCompressor ? '✅' : '⬜'} AC1:${util.ac1 ? '✅' : '⬜'} AC2:${util.ac2 ? '✅' : '⬜'}`,
    '',
    `⚡ **Electricity Meters:**`,
    `   • GRANDO: Start ${gElec.startKwh ?? '-'}${gElec.startPhotoUrl ? ' (📸)' : ''} → End ${gElec.endKwh ?? '-'}${gElec.endPhotoUrl ? ' (📸)' : ''} | Used: **${gUnits} kWh**`,
    `   • PRINTDOT: Start ${pElec.startKwh ?? '-'}${pElec.startPhotoUrl ? ' (📸)' : ''} → End ${pElec.endKwh ?? '-'}${pElec.endPhotoUrl ? ' (📸)' : ''} | Used: **${pUnits} kWh**`,
    '',
    `🖨️ **Machine 1 — GRANDO:**`,
    `   • Ink Tube Clip:${grando.inkTubeClip ? '✅' : '⬜'} Head Clean:${grando.headClean ? '✅' : '⬜'} Test Print*:${grando.testPrint ? '✅' : '⬜'}${grando.testPrintPhotoUrl ? ' (📸)' : ''}`,
    `   • Hiter 1:${grando.hiter1 ? '✅' : '⬜'} Deper Clean:${grando.deperClean ? '✅' : '⬜'} Hiter 2:${grando.hiter2 ? '✅' : '⬜'}`,
    '',
    `🖨️ **Machine 2 — PRINTDOT:**`,
    `   • Wastage Clip: ${pd.wastageClipOpen ? 'OPEN' : 'CLOSE'} | Test Print*:${pd.testPrint ? '✅' : '⬜'}${pd.testPrintPhotoUrl ? ' (📸)' : ''} | Hiter:${pd.hiter ? '✅' : '⬜'} Fan:${pd.hiterFan ? '✅' : '⬜'} West Ink Diba:${pd.westInkDiba ? '✅' : '⬜'}`,
    `   • Negative Pressure*: ${formatStockVal(pd.negativePressure)}${pd.negativePressurePhotoUrl ? ' (📸)' : ''}`,
    `   • Ink Lock*: ${lockColors} | ${inkLock.isLockedOff ? '🔒 LOCKED OFF' : 'OPEN'}${inkLock.photoUrl ? ' (📸)' : ''}`,
    '',
    `📦 **Stocks & Consumables:**`,
    ...paperLines,
    `   • Consumables: Paper Tap: ${formatStockVal(cons.paperTap)} | Tissue: ${formatStockVal(cons.tissue)} | CS: ${formatStockVal(cons.cs)} | Water: ${formatStockVal(cons.water)}`,
    `   • Ink GRANDO: C:${formatStockVal(gInk.c)} M:${formatStockVal(gInk.m)} Y:${formatStockVal(gInk.y)} K:${formatStockVal(gInk.k)}`,
    `   • Ink PRINTDOT: C:${formatStockVal(pInk.c)} M:${formatStockVal(pInk.m)} Y:${formatStockVal(pInk.y)} K:${formatStockVal(pInk.k)}`,
    '',
    `📊 **Production (*):**`,
    `   • GRANDO (${Number(prod.grandoTotalMtr || 0).toFixed(1)} m): ${formatProductionList(prod.grandoJobs)}`,
    `   • PRINTDOT (${Number(prod.printdotTotalMtr || 0).toFixed(1)} m): ${formatProductionList(prod.printdotJobs)}`,
    `   • **Combined Total:** ${Number(prod.combinedTotalMtr || 0).toFixed(1)} m`,
    '',
    `🧹 **Cleaning:** Machine & PC: ${clean.machineAndPcClean ? '✅' : '⬜'} | Machine Room: ${clean.machineRoomClean ? '✅' : '⬜'}`,
  ];

  if (doc.notes) {
    lines.push(`📝 **Notes:** ${doc.notes}`);
  }

  return lines.join('\n');
}

module.exports = {
  buildShiftChecklistChatSummary,
};
