/**
 * Shared parser for Elite Digital Print (EDP) Paper & Ink RawMaterialTransaction records.
 * Single source of truth used by PDF report generators and the EDP Printing Department Bot.
 */

function isEdpPaperMaterial(materialName) {
  const mRaw = String(materialName || '').trim();
  const mLower = mRaw.toLowerCase();
  return /^(a\+\+|a\+|a)$/i.test(mRaw) || /sublimation|butter\s*paper|\bpaper\b/i.test(mLower);
}

function parseEdpPaperTx(t) {
  if (!t) return null;
  const mRaw = String(t.materialName || '').trim();
  const mLower = mRaw.toLowerCase();
  if (!isEdpPaperMaterial(mRaw)) return null;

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
  let mtr = Number(t.meters) || Number(t.totalMeters) || (rolls * (Number(t.metersPerRoll) || 0)) || 0;
  if (!mtr && t.notes) {
    const noteMatch = String(t.notes).match(/Mtr:\s*([\d.]+)/i);
    if (noteMatch) {
      mtr = Number(noteMatch[1]) || 0;
    }
  }
  return {
    grade,
    panna: pannaWidth,
    rolls,
    mtr,
    isInward: String(t.type || '').toUpperCase() === 'INWARD',
  };
}

function parseEdpInkTx(t) {
  if (!t) return null;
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
  return {
    machine,
    colorName,
    liters,
    isInward: String(t.type || '').toUpperCase() === 'INWARD',
  };
}

module.exports = {
  isEdpPaperMaterial,
  parseEdpPaperTx,
  parseEdpInkTx,
};
