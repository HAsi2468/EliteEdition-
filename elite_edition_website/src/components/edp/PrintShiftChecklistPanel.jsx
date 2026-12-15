import React, { useCallback, useEffect, useState } from 'react';
import imageCompression from 'browser-image-compression';
import {
  Camera, CheckCircle2, ClipboardList, Zap, Lock, Printer, RefreshCw, Save, Send, Image as ImageIcon
} from 'lucide-react';
import { api } from '../../services/api';
import { triggerEliteAlert } from '../EliteModalDialog';

function getTodayYmdIst() {
  return new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);
}

function getDayNameFromYmd(ymd) {
  try {
    return new Date(`${ymd}T12:00:00+05:30`).toLocaleDateString('en-US', { weekday: 'long', timeZone: 'Asia/Kolkata' });
  } catch (_) {
    return '';
  }
}

function getNowHmIst() {
  try {
    return new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Kolkata' });
  } catch (_) {
    return '';
  }
}

function ToggleSwitch({ label, checked, onChange, star = false, onLabel = 'ON', offLabel = 'OFF' }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={Boolean(checked)}
      onClick={() => onChange(!checked)}
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '0.5rem',
        padding: '0.5rem 0.7rem',
        borderRadius: '10px',
        border: checked ? '1px solid rgba(34,197,94,0.55)' : '1px solid rgba(148,163,184,0.22)',
        background: checked ? 'rgba(22,163,74,0.16)' : 'rgba(15,23,42,0.6)',
        color: '#f8fafc',
        cursor: 'pointer',
        width: '100%',
        textAlign: 'left',
      }}
    >
      <span style={{ fontSize: '0.76rem', fontWeight: 700, color: checked ? '#dcfce7' : '#cbd5e1' }}>
        {label} {star && <span style={{ color: '#f59e0b', fontWeight: 900 }}>*</span>}
      </span>
      <span
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 5,
          padding: '2px 7px',
          borderRadius: '999px',
          background: checked ? '#16a34a' : '#334155',
          color: '#fff',
          fontSize: '0.66rem',
          fontWeight: 800,
          flexShrink: 0,
        }}
      >
        <span
          style={{
            width: 10,
            height: 10,
            borderRadius: '50%',
            background: '#fff',
          }}
        />
        {checked ? onLabel : offLabel}
      </span>
    </button>
  );
}

function PhotoProofSlot({ title, subtitle, photoUrl, uploading, required = false, onSelectFile, onClear }) {
  const inputId = React.useId();
  return (
    <div
      style={{
        padding: '0.65rem',
        borderRadius: '10px',
        border: photoUrl ? '1px solid rgba(34,197,94,0.45)' : '1px dashed rgba(148,163,184,0.35)',
        background: 'rgba(15,23,42,0.55)',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.45rem',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
        <div>
          <div style={{ fontSize: '0.75rem', fontWeight: 800, color: '#f8fafc' }}>
            {title} {required && <span style={{ color: '#ef4444' }}>*</span>}
          </div>
          {subtitle && <div style={{ fontSize: '0.67rem', color: '#94a3b8' }}>{subtitle}</div>}
        </div>
        {photoUrl && (
          <button
            type="button"
            onClick={onClear}
            style={{ background: 'none', border: 'none', color: '#f87171', fontSize: '0.7rem', fontWeight: 700, cursor: 'pointer' }}
          >
            Remove
          </button>
        )}
      </div>

      {photoUrl ? (
        <a href={photoUrl} target="_blank" rel="noreferrer" style={{ display: 'block', borderRadius: '8px', overflow: 'hidden', border: '1px solid rgba(148,163,184,0.25)' }}>
          <img src={photoUrl} alt={title} style={{ width: '100%', height: '120px', objectFit: 'cover', display: 'block' }} />
        </a>
      ) : null}

      <label
        htmlFor={inputId}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 6,
          padding: '0.45rem 0.7rem',
          borderRadius: '8px',
          background: uploading ? '#475569' : 'rgba(37,99,235,0.2)',
          border: '1px solid rgba(56,189,248,0.4)',
          color: '#7dd3fc',
          fontSize: '0.74rem',
          fontWeight: 700,
          cursor: uploading ? 'wait' : 'pointer',
        }}
      >
        <Camera size={14} /> {uploading ? 'Uploading...' : photoUrl ? 'Retake / Replace Photo' : 'Capture / Upload Photo'}
      </label>
      <input
        id={inputId}
        type="file"
        accept="image/*"
        capture="environment"
        disabled={uploading}
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) onSelectFile(f);
        }}
        style={{ display: 'none' }}
      />
    </div>
  );
}

const DEFAULT_PAPER = {
  '58': { aPlusPlus: '', aPlus: '', a: '' },
  '56': { aPlusPlus: '', aPlus: '', a: '' },
  '44': { aPlusPlus: '', aPlus: '', a: '' },
  '38': { aPlusPlus: '', aPlus: '', a: '' },
};

function createEmptyChecklist(date, shift) {
  return {
    date,
    dayOfWeek: getDayNameFromYmd(date),
    shift,
    operatorName: '',
    startTime: getNowHmIst(),
    endTime: '',
    stage: 'draft',
    mainSwitch: { grando: false, printdot: false },
    machine1Power: { ups: false, h1: false, h2: false },
    machine2Power: { ups: false, h1: false, h2: false },
    utilities: { airCompressor: false, ac1: false, ac2: false },
    grandoChecks: {
      inkTubeClip: false,
      headClean: false,
      testPrint: false,
      testPrintPhotoUrl: '',
      hiter1: false,
      deperClean: false,
      hiter2: false,
    },
    printdotChecks: {
      wastageClipOpen: false,
      testPrint: false,
      testPrintPhotoUrl: '',
      negativePressure: '',
      negativePressurePhotoUrl: '',
      hiter: false,
      hiterFan: false,
      westInkDiba: false,
      inkLock: { c: false, m: false, y: false, k: false, isLockedOff: false, photoUrl: '' },
    },
    electricity: {
      grando: { startKwh: '', startPhotoUrl: '', endKwh: '', endPhotoUrl: '', unitsUsed: 0 },
      printdot: { startKwh: '', startPhotoUrl: '', endKwh: '', endPhotoUrl: '', unitsUsed: 0 },
    },
    stocks: {
      paper: { ...DEFAULT_PAPER },
      consumables: { paperTap: '', tissue: '', cs: '', water: '' },
      ink: {
        grando: { c: '', m: '', y: '', k: '' },
        printdot: { c: '', m: '', y: '', k: '' },
      },
    },
    production: {
      grandoJobs: [],
      grandoTotalMtr: 0,
      printdotJobs: [],
      printdotTotalMtr: 0,
      combinedTotalMtr: 0,
    },
    cleaning: { machineAndPcClean: false, machineRoomClean: false },
    notes: '',
  };
}

function hydrateFormState(raw, fallbackDate, fallbackShift) {
  const base = createEmptyChecklist(fallbackDate, fallbackShift);
  if (!raw) return base;
  return {
    ...base,
    ...raw,
    mainSwitch: { ...base.mainSwitch, ...(raw.mainSwitch || {}) },
    machine1Power: { ...base.machine1Power, ...(raw.machine1Power || {}) },
    machine2Power: { ...base.machine2Power, ...(raw.machine2Power || {}) },
    utilities: { ...base.utilities, ...(raw.utilities || {}) },
    grandoChecks: { ...base.grandoChecks, ...(raw.grandoChecks || {}) },
    printdotChecks: {
      ...base.printdotChecks,
      ...(raw.printdotChecks || {}),
      inkLock: { ...base.printdotChecks.inkLock, ...(raw.printdotChecks?.inkLock || {}) },
    },
    electricity: {
      grando: {
        ...base.electricity.grando,
        ...(raw.electricity?.grando || {}),
        startKwh: raw.electricity?.grando?.startKwh ?? '',
        endKwh: raw.electricity?.grando?.endKwh ?? '',
      },
      printdot: {
        ...base.electricity.printdot,
        ...(raw.electricity?.printdot || {}),
        startKwh: raw.electricity?.printdot?.startKwh ?? '',
        endKwh: raw.electricity?.printdot?.endKwh ?? '',
      },
    },
    stocks: {
      paper: {
        '58': { ...DEFAULT_PAPER['58'], ...(raw.stocks?.paper?.['58'] || {}) },
        '56': { ...DEFAULT_PAPER['56'], ...(raw.stocks?.paper?.['56'] || {}) },
        '44': { ...DEFAULT_PAPER['44'], ...(raw.stocks?.paper?.['44'] || {}) },
        '38': { ...DEFAULT_PAPER['38'], ...(raw.stocks?.paper?.['38'] || {}) },
      },
      consumables: { ...base.stocks.consumables, ...(raw.stocks?.consumables || {}) },
      ink: {
        grando: { ...base.stocks.ink.grando, ...(raw.stocks?.ink?.grando || {}) },
        printdot: { ...base.stocks.ink.printdot, ...(raw.stocks?.ink?.printdot || {}) },
      },
    },
    production: raw.autoProduction || raw.production || base.production,
    cleaning: { ...base.cleaning, ...(raw.cleaning || {}) },
  };
}

/**
 * Digital Printing Morning / Night Shift Checklist
 * Mirrors every checkbox as a toggle switch, every blank line as an input field,
 * enforces Start/End electricity meter & Ink Lock OFF photos, auto-populates JobPrintLog
 * production, and posts * task proofs + summary to "EDP | Printing Department".
 */
export function PrintShiftChecklistPanel({ currentUser, operatorsList = [] }) {
  const [selectedDate, setSelectedDate] = useState(getTodayYmdIst);
  const [selectedShift, setSelectedShift] = useState(() => {
    const hr = Number(getNowHmIst().split(':')[0] || 9);
    return hr >= 20 || hr < 8 ? 'Night' : 'Morning';
  });
  const [form, setForm] = useState(() => createEmptyChecklist(getTodayYmdIst(), 'Morning'));
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingSlot, setUploadingSlot] = useState('');

  const loadChecklist = useCallback(async (date = selectedDate, shift = selectedShift) => {
    setLoading(true);
    try {
      const res = await api.getPrintShiftChecklists({ date, shift, limit: 20 });
      if (res?.success && res.data) {
        const hydrated = hydrateFormState(res.data.activeChecklist, date, shift);
        if (!hydrated.operatorName && currentUser?.name) {
          hydrated.operatorName = currentUser.name;
        }
        setForm(hydrated);
        setHistory(Array.isArray(res.data.history) ? res.data.history : []);
      }
    } catch (err) {
      triggerEliteAlert(err?.message || 'Failed to load shift checklist.', 'error');
    } finally {
      setLoading(false);
    }
  }, [selectedDate, selectedShift, currentUser]);

  useEffect(() => {
    loadChecklist(selectedDate, selectedShift);
  }, [selectedDate, selectedShift, loadChecklist]);

  const handlePhotoUpload = async (slotKey, file, applyUrl) => {
    setUploadingSlot(slotKey);
    try {
      let uploadTarget = file;
      try {
        uploadTarget = await imageCompression(file, {
          maxSizeMB: 0.75,
          maxWidthOrHeight: 1600,
          useWebWorker: true,
        });
      } catch (_) {}
      const res = await api.uploadImage(uploadTarget, 'edp-checklists');
      const url = res?.url || res?.fileUrl || '';
      if (!url) throw new Error('Upload succeeded without file URL.');
      applyUrl(url);
    } catch (err) {
      triggerEliteAlert(err?.message || 'Photo upload failed.', 'error');
    } finally {
      setUploadingSlot('');
    }
  };

  const handleSubmit = async (action) => {
    if (action === 'submit_start') {
      if (form.electricity.grando.startKwh === '' || form.electricity.printdot.startKwh === '') {
        triggerEliteAlert('Please enter Start Meter Reading (kWh) for both GRANDO and PRINTDOT before submitting Start Shift.', 'error');
        return;
      }
    }
    if (action === 'submit_end') {
      if (form.electricity.grando.endKwh === '' || form.electricity.printdot.endKwh === '') {
        triggerEliteAlert('Please enter End Meter Reading (kWh) for both GRANDO and PRINTDOT before closing Shift.', 'error');
        return;
      }
    }
    setSaving(true);
    try {
      const payload = {
        ...form,
        date: selectedDate,
        dayOfWeek: form.dayOfWeek || getDayNameFromYmd(selectedDate),
        shift: selectedShift,
        action,
        electricity: {
          grando: {
            ...form.electricity.grando,
            startKwh: form.electricity.grando.startKwh === '' ? null : Number(form.electricity.grando.startKwh),
            endKwh: form.electricity.grando.endKwh === '' ? null : Number(form.electricity.grando.endKwh),
          },
          printdot: {
            ...form.electricity.printdot,
            startKwh: form.electricity.printdot.startKwh === '' ? null : Number(form.electricity.printdot.startKwh),
            endKwh: form.electricity.printdot.endKwh === '' ? null : Number(form.electricity.printdot.endKwh),
          },
        },
      };
      const res = await api.savePrintShiftChecklist(payload);
      if (!res?.success) {
        throw new Error(res?.error || 'Could not save shift checklist.');
      }
      const msg = action === 'submit_start'
        ? 'Start Shift saved & Meter Photos posted to EDP | Printing Department!'
        : action === 'submit_end'
          ? 'End Shift saved & Meter + Ink Lock photos posted to EDP | Printing Department!'
          : 'Checklist draft saved!';
      triggerEliteAlert(msg, 'success');
      await loadChecklist(selectedDate, selectedShift);
    } catch (err) {
      triggerEliteAlert(err?.message || 'Failed to save checklist.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const grandoUnits = form.electricity.grando.startKwh !== '' && form.electricity.grando.endKwh !== ''
    ? Math.max(0, Number(form.electricity.grando.endKwh) - Number(form.electricity.grando.startKwh)).toFixed(2)
    : '0.00';
  const printdotUnits = form.electricity.printdot.startKwh !== '' && form.electricity.printdot.endKwh !== ''
    ? Math.max(0, Number(form.electricity.printdot.endKwh) - Number(form.electricity.printdot.startKwh)).toFixed(2)
    : '0.00';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      {/* Sheet Header Bar */}
      <div
        className="glass-panel"
        style={{
          padding: '1rem 1.15rem',
          borderLeft: '4px solid #22c55e',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.85rem',
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem' }}>
          <div>
            <div style={{ fontSize: '1rem', fontWeight: 900, color: '#4ade80', display: 'flex', alignItems: 'center', gap: 7 }}>
              <ClipboardList size={19} /> DIGITAL PRINTING MORNING / NIGHT CHECKLIST
            </div>
            <div style={{ fontSize: '0.74rem', color: '#94a3b8', marginTop: 2 }}>
              Every checkbox is a live toggle • Blank fields accept entry • All <span style={{ color: '#f59e0b', fontWeight: 800 }}>*</span> &amp; shift-change photos auto-post to <strong>EDP | Printing Department</strong>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            <span
              style={{
                padding: '4px 10px',
                borderRadius: '999px',
                fontSize: '0.72rem',
                fontWeight: 800,
                background: form.stage === 'completed' ? 'rgba(34,197,94,0.2)' : form.stage === 'start_submitted' ? 'rgba(56,189,248,0.2)' : 'rgba(148,163,184,0.2)',
                color: form.stage === 'completed' ? '#4ade80' : form.stage === 'start_submitted' ? '#38bdf8' : '#cbd5e1',
              }}
            >
              {form.stage === 'completed' ? 'Completed' : form.stage === 'start_submitted' ? 'Start Submitted' : 'Draft'}
            </span>
            <button
              type="button"
              onClick={() => loadChecklist(selectedDate, selectedShift)}
              disabled={loading}
              style={{ padding: '0.4rem 0.75rem', borderRadius: '8px', border: '1px solid rgba(148,163,184,0.3)', background: 'transparent', color: '#cbd5e1', fontSize: '0.76rem', fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 5 }}
            >
              <RefreshCw size={13} /> Reload
            </button>
          </div>
        </div>

        {/* Date, Day, Shift, Operator, Start/End Time Inputs */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '0.6rem' }}>
          <label style={{ fontSize: '0.72rem', color: '#94a3b8', fontWeight: 700 }}>
            DATE
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              style={{ width: '100%', marginTop: 4 }}
            />
          </label>
          <label style={{ fontSize: '0.72rem', color: '#94a3b8', fontWeight: 700 }}>
            DAY
            <input
              type="text"
              value={form.dayOfWeek || ''}
              onChange={(e) => setForm((p) => ({ ...p, dayOfWeek: e.target.value }))}
              placeholder="Monday..."
              style={{ width: '100%', marginTop: 4 }}
            />
          </label>
          <div>
            <div style={{ fontSize: '0.72rem', color: '#94a3b8', fontWeight: 700, marginBottom: 4 }}>SHIFT</div>
            <div style={{ display: 'flex', gap: '0.4rem' }}>
              {['Morning', 'Night'].map((sh) => (
                <button
                  key={sh}
                  type="button"
                  onClick={() => setSelectedShift(sh)}
                  style={{
                    flex: 1,
                    padding: '0.45rem',
                    borderRadius: '8px',
                    border: selectedShift === sh ? '1px solid #38bdf8' : '1px solid rgba(148,163,184,0.25)',
                    background: selectedShift === sh ? 'rgba(56,189,248,0.2)' : 'transparent',
                    color: selectedShift === sh ? '#38bdf8' : '#cbd5e1',
                    fontWeight: 800,
                    fontSize: '0.78rem',
                    cursor: 'pointer',
                  }}
                >
                  {sh === 'Morning' ? '☀️ Morning' : '🌙 Night'}
                </button>
              ))}
            </div>
          </div>
          <label style={{ fontSize: '0.72rem', color: '#94a3b8', fontWeight: 700 }}>
            OPERATOR
            <input
              list="edp-checklist-operators"
              value={form.operatorName}
              onChange={(e) => setForm((p) => ({ ...p, operatorName: e.target.value }))}
              placeholder="Operator Name"
              style={{ width: '100%', marginTop: 4 }}
            />
            <datalist id="edp-checklist-operators">
              {operatorsList.map((op) => <option key={op} value={op} />)}
            </datalist>
          </label>
          <label style={{ fontSize: '0.72rem', color: '#94a3b8', fontWeight: 700 }}>
            START TIME
            <input
              type="time"
              value={form.startTime || ''}
              onChange={(e) => setForm((p) => ({ ...p, startTime: e.target.value }))}
              style={{ width: '100%', marginTop: 4 }}
            />
          </label>
          <label style={{ fontSize: '0.72rem', color: '#94a3b8', fontWeight: 700 }}>
            END TIME
            <input
              type="time"
              value={form.endTime || ''}
              onChange={(e) => setForm((p) => ({ ...p, endTime: e.target.value }))}
              style={{ width: '100%', marginTop: 4 }}
            />
          </label>
        </div>
      </div>

      {/* SECTION 1: MAIN SWITCH & UTILITIES */}
      <div className="glass-panel" style={{ padding: '1rem', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
        <div style={{ fontSize: '0.84rem', fontWeight: 800, color: '#38bdf8' }}>
          1. MACHINE MAIN SWITCHED ON / OFF &amp; UTILITIES
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.75rem' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
            <div style={{ fontSize: '0.72rem', fontWeight: 800, color: '#94a3b8' }}>MACHINE 1 (GRANDO)</div>
            <ToggleSwitch label="Main Switch" checked={form.mainSwitch.grando} onChange={(v) => setForm((p) => ({ ...p, mainSwitch: { ...p.mainSwitch, grando: v } }))} />
            <ToggleSwitch label="UPS" checked={form.machine1Power.ups} onChange={(v) => setForm((p) => ({ ...p, machine1Power: { ...p.machine1Power, ups: v } }))} />
            <ToggleSwitch label="H1" checked={form.machine1Power.h1} onChange={(v) => setForm((p) => ({ ...p, machine1Power: { ...p.machine1Power, h1: v } }))} />
            <ToggleSwitch label="H2" checked={form.machine1Power.h2} onChange={(v) => setForm((p) => ({ ...p, machine1Power: { ...p.machine1Power, h2: v } }))} />
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
            <div style={{ fontSize: '0.72rem', fontWeight: 800, color: '#94a3b8' }}>MACHINE 2 (PRINTDOT)</div>
            <ToggleSwitch label="Main Switch" checked={form.mainSwitch.printdot} onChange={(v) => setForm((p) => ({ ...p, mainSwitch: { ...p.mainSwitch, printdot: v } }))} />
            <ToggleSwitch label="UPS" checked={form.machine2Power.ups} onChange={(v) => setForm((p) => ({ ...p, machine2Power: { ...p.machine2Power, ups: v } }))} />
            <ToggleSwitch label="H1" checked={form.machine2Power.h1} onChange={(v) => setForm((p) => ({ ...p, machine2Power: { ...p.machine2Power, h1: v } }))} />
            <ToggleSwitch label="H2" checked={form.machine2Power.h2} onChange={(v) => setForm((p) => ({ ...p, machine2Power: { ...p.machine2Power, h2: v } }))} />
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
            <div style={{ fontSize: '0.72rem', fontWeight: 800, color: '#94a3b8' }}>PLANT UTILITIES</div>
            <ToggleSwitch label="AIR COMPRESSOR" checked={form.utilities.airCompressor} onChange={(v) => setForm((p) => ({ ...p, utilities: { ...p.utilities, airCompressor: v } }))} />
            <ToggleSwitch label="A.C. 1" checked={form.utilities.ac1} onChange={(v) => setForm((p) => ({ ...p, utilities: { ...p.utilities, ac1: v } }))} />
            <ToggleSwitch label="A.C. 2" checked={form.utilities.ac2} onChange={(v) => setForm((p) => ({ ...p, utilities: { ...p.utilities, ac2: v } }))} />
          </div>
        </div>
      </div>

      {/* SECTION 2: MANDATORY 3 SHIFT-CHANGE PHOTOS (ELECTRICITY METERS + INK LOCK OFF) */}
      <div className="glass-panel" style={{ padding: '1rem', borderLeft: '4px solid #f59e0b', display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
          <div style={{ fontSize: '0.86rem', fontWeight: 800, color: '#fbbf24', display: 'flex', alignItems: 'center', gap: 6 }}>
            <Zap size={17} /> 2. SHIFT-CHANGE MANDATORY METER &amp; INK LOCK PHOTOS
          </div>
          <div style={{ fontSize: '0.74rem', color: '#e2e8f0' }}>
            GRANDO Used: <strong style={{ color: '#38bdf8' }}>{grandoUnits} kWh</strong> • PRINTDOT Used: <strong style={{ color: '#c084fc' }}>{printdotUnits} kWh</strong>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: '0.75rem' }}>
          {/* Machine 1 Electricity Start & End */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', padding: '0.75rem', borderRadius: '10px', background: 'rgba(15,23,42,0.5)' }}>
            <div style={{ fontSize: '0.76rem', fontWeight: 800, color: '#38bdf8' }}>MACHINE 1 (GRANDO) ELECTRICITY METER</div>
            <label style={{ fontSize: '0.7rem', color: '#94a3b8' }}>
              Start Meter Reading (kWh) <span style={{ color: '#ef4444' }}>*</span>
              <input
                type="number"
                step="0.01"
                value={form.electricity.grando.startKwh}
                onChange={(e) => setForm((p) => ({ ...p, electricity: { ...p.electricity, grando: { ...p.electricity.grando, startKwh: e.target.value } } }))}
                placeholder="e.g. 12450.5"
                style={{ width: '100%', marginTop: 3 }}
              />
            </label>
            <PhotoProofSlot
              title="Machine 1 Start Meter Photo"
              required
              photoUrl={form.electricity.grando.startPhotoUrl}
              uploading={uploadingSlot === 'g_start'}
              onClear={() => setForm((p) => ({ ...p, electricity: { ...p.electricity, grando: { ...p.electricity.grando, startPhotoUrl: '' } } }))}
              onSelectFile={(f) => handlePhotoUpload('g_start', f, (url) => setForm((p) => ({ ...p, electricity: { ...p.electricity, grando: { ...p.electricity.grando, startPhotoUrl: url } } })))}
            />
            <label style={{ fontSize: '0.7rem', color: '#94a3b8', marginTop: 4 }}>
              End Meter Reading (kWh) <span style={{ color: '#ef4444' }}>*</span>
              <input
                type="number"
                step="0.01"
                value={form.electricity.grando.endKwh}
                onChange={(e) => setForm((p) => ({ ...p, electricity: { ...p.electricity, grando: { ...p.electricity.grando, endKwh: e.target.value } } }))}
                placeholder="e.g. 12492.0"
                style={{ width: '100%', marginTop: 3 }}
              />
            </label>
            <PhotoProofSlot
              title="Machine 1 End Meter Photo"
              required
              photoUrl={form.electricity.grando.endPhotoUrl}
              uploading={uploadingSlot === 'g_end'}
              onClear={() => setForm((p) => ({ ...p, electricity: { ...p.electricity, grando: { ...p.electricity.grando, endPhotoUrl: '' } } }))}
              onSelectFile={(f) => handlePhotoUpload('g_end', f, (url) => setForm((p) => ({ ...p, electricity: { ...p.electricity, grando: { ...p.electricity.grando, endPhotoUrl: url } } })))}
            />
          </div>

          {/* Machine 2 Electricity Start & End */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', padding: '0.75rem', borderRadius: '10px', background: 'rgba(15,23,42,0.5)' }}>
            <div style={{ fontSize: '0.76rem', fontWeight: 800, color: '#c084fc' }}>MACHINE 2 (PRINTDOT) ELECTRICITY METER</div>
            <label style={{ fontSize: '0.7rem', color: '#94a3b8' }}>
              Start Meter Reading (kWh) <span style={{ color: '#ef4444' }}>*</span>
              <input
                type="number"
                step="0.01"
                value={form.electricity.printdot.startKwh}
                onChange={(e) => setForm((p) => ({ ...p, electricity: { ...p.electricity, printdot: { ...p.electricity.printdot, startKwh: e.target.value } } }))}
                placeholder="e.g. 8810.2"
                style={{ width: '100%', marginTop: 3 }}
              />
            </label>
            <PhotoProofSlot
              title="Machine 2 Start Meter Photo"
              required
              photoUrl={form.electricity.printdot.startPhotoUrl}
              uploading={uploadingSlot === 'p_start'}
              onClear={() => setForm((p) => ({ ...p, electricity: { ...p.electricity, printdot: { ...p.electricity.printdot, startPhotoUrl: '' } } }))}
              onSelectFile={(f) => handlePhotoUpload('p_start', f, (url) => setForm((p) => ({ ...p, electricity: { ...p.electricity, printdot: { ...p.electricity.printdot, startPhotoUrl: url } } })))}
            />
            <label style={{ fontSize: '0.7rem', color: '#94a3b8', marginTop: 4 }}>
              End Meter Reading (kWh) <span style={{ color: '#ef4444' }}>*</span>
              <input
                type="number"
                step="0.01"
                value={form.electricity.printdot.endKwh}
                onChange={(e) => setForm((p) => ({ ...p, electricity: { ...p.electricity, printdot: { ...p.electricity.printdot, endKwh: e.target.value } } }))}
                placeholder="e.g. 8846.8"
                style={{ width: '100%', marginTop: 3 }}
              />
            </label>
            <PhotoProofSlot
              title="Machine 2 End Meter Photo"
              required
              photoUrl={form.electricity.printdot.endPhotoUrl}
              uploading={uploadingSlot === 'p_end'}
              onClear={() => setForm((p) => ({ ...p, electricity: { ...p.electricity, printdot: { ...p.electricity.printdot, endPhotoUrl: '' } } }))}
              onSelectFile={(f) => handlePhotoUpload('p_end', f, (url) => setForm((p) => ({ ...p, electricity: { ...p.electricity, printdot: { ...p.electricity.printdot, endPhotoUrl: url } } })))}
            />
          </div>

          {/* Ink Lock OFF Photo */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', padding: '0.75rem', borderRadius: '10px', background: 'rgba(15,23,42,0.5)' }}>
            <div style={{ fontSize: '0.76rem', fontWeight: 800, color: '#f87171', display: 'flex', alignItems: 'center', gap: 5 }}>
              <Lock size={14} /> INK LOCK ON / OFF * (WHEN MACHINE OFF)
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.4rem' }}>
              {['c', 'm', 'y', 'k'].map((ch) => (
                <ToggleSwitch
                  key={ch}
                  label={`Ink Lock ${ch.toUpperCase()}`}
                  checked={form.printdotChecks.inkLock[ch]}
                  onChange={(v) => setForm((p) => ({ ...p, printdotChecks: { ...p.printdotChecks, inkLock: { ...p.printdotChecks.inkLock, [ch]: v } } }))}
                />
              ))}
            </div>
            <ToggleSwitch
              label="Machine Off — Ink Locked"
              checked={form.printdotChecks.inkLock.isLockedOff}
              onLabel="LOCKED"
              offLabel="OPEN"
              onChange={(v) => setForm((p) => ({ ...p, printdotChecks: { ...p.printdotChecks, inkLock: { ...p.printdotChecks.inkLock, isLockedOff: v } } }))}
            />
            <PhotoProofSlot
              title="Ink Lock OFF Photo"
              subtitle="Mandatory whenever machine is switched OFF"
              required
              photoUrl={form.printdotChecks.inkLock.photoUrl}
              uploading={uploadingSlot === 'ink_lock'}
              onClear={() => setForm((p) => ({ ...p, printdotChecks: { ...p.printdotChecks, inkLock: { ...p.printdotChecks.inkLock, photoUrl: '' } } }))}
              onSelectFile={(f) => handlePhotoUpload('ink_lock', f, (url) => setForm((p) => ({ ...p, printdotChecks: { ...p.printdotChecks, inkLock: { ...p.printdotChecks.inkLock, photoUrl: url } } })))}
            />
          </div>
        </div>
      </div>

      {/* SECTION 3: MACHINE 1 (GRANDO) & MACHINE 2 (PRINTDOT) DAILY CHECKS */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '1rem' }}>
        <div className="glass-panel" style={{ padding: '1rem', display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
          <div style={{ fontSize: '0.84rem', fontWeight: 800, color: '#38bdf8' }}>3A. MACHINE 1 — GRANDO CHECKS</div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.45rem' }}>
            <ToggleSwitch label="INK TUBE CLIP" checked={form.grandoChecks.inkTubeClip} onChange={(v) => setForm((p) => ({ ...p, grandoChecks: { ...p.grandoChecks, inkTubeClip: v } }))} />
            <ToggleSwitch label="HEAD CLEAN" checked={form.grandoChecks.headClean} onChange={(v) => setForm((p) => ({ ...p, grandoChecks: { ...p.grandoChecks, headClean: v } }))} />
            <ToggleSwitch label="HITER 1" checked={form.grandoChecks.hiter1} onChange={(v) => setForm((p) => ({ ...p, grandoChecks: { ...p.grandoChecks, hiter1: v } }))} />
            <ToggleSwitch label="DEPER CLEAN" checked={form.grandoChecks.deperClean} onChange={(v) => setForm((p) => ({ ...p, grandoChecks: { ...p.grandoChecks, deperClean: v } }))} />
            <ToggleSwitch label="HITER 2" checked={form.grandoChecks.hiter2} onChange={(v) => setForm((p) => ({ ...p, grandoChecks: { ...p.grandoChecks, hiter2: v } }))} />
            <ToggleSwitch label="TEST PRINT" star checked={form.grandoChecks.testPrint} onChange={(v) => setForm((p) => ({ ...p, grandoChecks: { ...p.grandoChecks, testPrint: v } }))} />
          </div>
          <PhotoProofSlot
            title="GRANDO Test Print *"
            subtitle="Auto-posts to EDP | Printing Department"
            photoUrl={form.grandoChecks.testPrintPhotoUrl}
            uploading={uploadingSlot === 'g_test'}
            onClear={() => setForm((p) => ({ ...p, grandoChecks: { ...p.grandoChecks, testPrintPhotoUrl: '' } }))}
            onSelectFile={(f) => handlePhotoUpload('g_test', f, (url) => setForm((p) => ({ ...p, grandoChecks: { ...p.grandoChecks, testPrintPhotoUrl: url, testPrint: true } })))}
          />
        </div>

        <div className="glass-panel" style={{ padding: '1rem', display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
          <div style={{ fontSize: '0.84rem', fontWeight: 800, color: '#c084fc' }}>3B. MACHINE 2 — PRINTDOT CHECKS</div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.45rem' }}>
            <ToggleSwitch label="WESTAGE CLIP" onLabel="OPEN" offLabel="CLOSE" checked={form.printdotChecks.wastageClipOpen} onChange={(v) => setForm((p) => ({ ...p, printdotChecks: { ...p.printdotChecks, wastageClipOpen: v } }))} />
            <ToggleSwitch label="TEST PRINT" star checked={form.printdotChecks.testPrint} onChange={(v) => setForm((p) => ({ ...p, printdotChecks: { ...p.printdotChecks, testPrint: v } }))} />
            <ToggleSwitch label="HITER" checked={form.printdotChecks.hiter} onChange={(v) => setForm((p) => ({ ...p, printdotChecks: { ...p.printdotChecks, hiter: v } }))} />
            <ToggleSwitch label="HITER FAN" checked={form.printdotChecks.hiterFan} onChange={(v) => setForm((p) => ({ ...p, printdotChecks: { ...p.printdotChecks, hiterFan: v } }))} />
            <ToggleSwitch label="WEST INK DIBA" checked={form.printdotChecks.westInkDiba} onChange={(v) => setForm((p) => ({ ...p, printdotChecks: { ...p.printdotChecks, westInkDiba: v } }))} />
          </div>
          <label style={{ fontSize: '0.72rem', color: '#94a3b8', fontWeight: 700 }}>
            NEGATIVE PRESSURE <span style={{ color: '#f59e0b' }}>*</span>
            <input
              type="text"
              value={form.printdotChecks.negativePressure}
              onChange={(e) => setForm((p) => ({ ...p, printdotChecks: { ...p.printdotChecks, negativePressure: e.target.value } }))}
              placeholder="Enter Negative Pressure reading..."
              style={{ width: '100%', marginTop: 3 }}
            />
          </label>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
            <PhotoProofSlot
              title="PRINTDOT Test Print *"
              photoUrl={form.printdotChecks.testPrintPhotoUrl}
              uploading={uploadingSlot === 'p_test'}
              onClear={() => setForm((p) => ({ ...p, printdotChecks: { ...p.printdotChecks, testPrintPhotoUrl: '' } }))}
              onSelectFile={(f) => handlePhotoUpload('p_test', f, (url) => setForm((p) => ({ ...p, printdotChecks: { ...p.printdotChecks, testPrintPhotoUrl: url, testPrint: true } })))}
            />
            <PhotoProofSlot
              title="Negative Pressure *"
              photoUrl={form.printdotChecks.negativePressurePhotoUrl}
              uploading={uploadingSlot === 'p_neg'}
              onClear={() => setForm((p) => ({ ...p, printdotChecks: { ...p.printdotChecks, negativePressurePhotoUrl: '' } }))}
              onSelectFile={(f) => handlePhotoUpload('p_neg', f, (url) => setForm((p) => ({ ...p, printdotChecks: { ...p.printdotChecks, negativePressurePhotoUrl: url } })))}
            />
          </div>
        </div>
      </div>

      {/* SECTION 4: STOCKS MATRIX (PAPER 58"/56"/44"/38", TAP/TISSUE/CS/WATER, INK C/M/Y/K) */}
      <div className="glass-panel" style={{ padding: '1rem', display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
        <div style={{ fontSize: '0.84rem', fontWeight: 800, color: '#fbbf24' }}>4. STOCKS &amp; CONSUMABLES</div>

        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.78rem' }}>
            <thead>
              <tr style={{ color: '#94a3b8', borderBottom: '1px solid rgba(148,163,184,0.2)' }}>
                <th style={{ textAlign: 'left', padding: '6px' }}>PAPER WIDTH</th>
                <th style={{ textAlign: 'left', padding: '6px' }}>A++</th>
                <th style={{ textAlign: 'left', padding: '6px' }}>A+</th>
                <th style={{ textAlign: 'left', padding: '6px' }}>A</th>
              </tr>
            </thead>
            <tbody>
              {['58', '56', '44', '38'].map((w) => (
                <tr key={w} style={{ borderBottom: '1px solid rgba(148,163,184,0.1)' }}>
                  <td style={{ padding: '6px', fontWeight: 800, color: '#f8fafc' }}>{w}&Prime;</td>
                  {['aPlusPlus', 'aPlus', 'a'].map((grade) => (
                    <td key={grade} style={{ padding: '4px' }}>
                      <input
                        type="text"
                        value={form.stocks.paper[w]?.[grade] || ''}
                        onChange={(e) => setForm((p) => ({
                          ...p,
                          stocks: {
                            ...p.stocks,
                            paper: {
                              ...p.stocks.paper,
                              [w]: { ...p.stocks.paper[w], [grade]: e.target.value },
                            },
                          },
                        }))}
                        placeholder="Rolls / m"
                        style={{ width: '100%', minWidth: 75, padding: '4px 6px', fontSize: '0.76rem' }}
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: '0.55rem' }}>
          {[
            { key: 'paperTap', label: 'PAPER TAP' },
            { key: 'tissue', label: 'TISSUE' },
            { key: 'cs', label: 'CS' },
            { key: 'water', label: 'WATER' },
          ].map((item) => (
            <label key={item.key} style={{ fontSize: '0.71rem', color: '#94a3b8', fontWeight: 700 }}>
              {item.label}
              <input
                type="text"
                value={form.stocks.consumables[item.key] || ''}
                onChange={(e) => setForm((p) => ({
                  ...p,
                  stocks: { ...p.stocks, consumables: { ...p.stocks.consumables, [item.key]: e.target.value } },
                }))}
                placeholder={`Enter ${item.label}`}
                style={{ width: '100%', marginTop: 3 }}
              />
            </label>
          ))}
        </div>

        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.78rem' }}>
            <thead>
              <tr style={{ color: '#94a3b8', borderBottom: '1px solid rgba(148,163,184,0.2)' }}>
                <th style={{ textAlign: 'left', padding: '6px' }}>INK</th>
                <th style={{ textAlign: 'left', padding: '6px' }}>C</th>
                <th style={{ textAlign: 'left', padding: '6px' }}>M</th>
                <th style={{ textAlign: 'left', padding: '6px' }}>Y</th>
                <th style={{ textAlign: 'left', padding: '6px' }}>K</th>
              </tr>
            </thead>
            <tbody>
              {[
                { key: 'grando', label: 'GRANDO' },
                { key: 'printdot', label: 'PRINTDOT' },
              ].map((mRow) => (
                <tr key={mRow.key} style={{ borderBottom: '1px solid rgba(148,163,184,0.1)' }}>
                  <td style={{ padding: '6px', fontWeight: 800, color: '#f8fafc' }}>{mRow.label}</td>
                  {['c', 'm', 'y', 'k'].map((ch) => (
                    <td key={ch} style={{ padding: '4px' }}>
                      <input
                        type="text"
                        value={form.stocks.ink[mRow.key]?.[ch] || ''}
                        onChange={(e) => setForm((p) => ({
                          ...p,
                          stocks: {
                            ...p.stocks,
                            ink: {
                              ...p.stocks.ink,
                              [mRow.key]: { ...p.stocks.ink[mRow.key], [ch]: e.target.value },
                            },
                          },
                        }))}
                        placeholder="Ltr / %"
                        style={{ width: '100%', minWidth: 65, padding: '4px 6px', fontSize: '0.76rem' }}
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* SECTION 5: AUTO-SYNCED PRODUCTION SUMMARY + HYGIENE TOGGLES */}
      <div className="glass-panel" style={{ padding: '1rem', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
          <div style={{ fontSize: '0.84rem', fontWeight: 800, color: '#38bdf8' }}>
            5. PRODUCTION * (AUTO-SYNCED FROM PRINT LOGS) &amp; CLEANING
          </div>
          <span style={{ fontSize: '0.75rem', fontWeight: 800, color: '#4ade80' }}>
            Combined Shift Total: {Number(form.production?.combinedTotalMtr || 0).toFixed(1)} m
          </span>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '0.75rem' }}>
          {[
            { label: 'GRANDO', rows: form.production?.grandoJobs || [], total: form.production?.grandoTotalMtr || 0 },
            { label: 'PRINTDOT', rows: form.production?.printdotJobs || [], total: form.production?.printdotTotalMtr || 0 },
          ].map((block) => (
            <div key={block.label} style={{ padding: '0.65rem', borderRadius: '10px', background: 'rgba(15,23,42,0.55)', border: '1px solid rgba(148,163,184,0.18)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.75rem', fontWeight: 800, color: '#e2e8f0', marginBottom: 6 }}>
                <span><Printer size={13} style={{ display: 'inline', marginRight: 4 }} /> {block.label}</span>
                <span style={{ color: '#38bdf8' }}>{Number(block.total).toFixed(1)} m</span>
              </div>
              {block.rows.length === 0 ? (
                <div style={{ fontSize: '0.72rem', color: '#64748b' }}>No print logs recorded for {selectedDate} ({selectedShift}) yet.</div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 3, fontSize: '0.73rem', color: '#cbd5e1' }}>
                  {block.rows.map((r, i) => (
                    <div key={i} style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span>Job #{r.jobNo} {r.pass ? `(${r.pass})` : ''}</span>
                      <strong>{Number(r.totalMtr || 0).toFixed(1)} m</strong>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '0.5rem' }}>
          <ToggleSwitch label="MACHIN AND ITS PC CLEAN" checked={form.cleaning.machineAndPcClean} onChange={(v) => setForm((p) => ({ ...p, cleaning: { ...p.cleaning, machineAndPcClean: v } }))} />
          <ToggleSwitch label="MACHIN ROOM CLEAN" checked={form.cleaning.machineRoomClean} onChange={(v) => setForm((p) => ({ ...p, cleaning: { ...p.cleaning, machineRoomClean: v } }))} />
        </div>

        <label style={{ fontSize: '0.72rem', color: '#94a3b8', fontWeight: 700 }}>
          SHIFT HANDOVER NOTES (OPTIONAL)
          <input
            type="text"
            value={form.notes || ''}
            onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))}
            placeholder="Any ink/head issue, pending roll, or handover message..."
            style={{ width: '100%', marginTop: 4 }}
          />
        </label>

        {/* Action Buttons */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.6rem', justifyContent: 'flex-end', marginTop: '0.25rem' }}>
          <button
            type="button"
            disabled={saving || Boolean(uploadingSlot)}
            onClick={() => handleSubmit('save')}
            style={{ padding: '0.55rem 0.95rem', borderRadius: '9px', border: '1px solid rgba(148,163,184,0.3)', background: 'transparent', color: '#cbd5e1', fontWeight: 700, fontSize: '0.8rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6 }}
          >
            <Save size={14} /> Save Draft
          </button>
          <button
            type="button"
            disabled={saving || Boolean(uploadingSlot)}
            onClick={() => handleSubmit('submit_start')}
            style={{ padding: '0.55rem 1rem', borderRadius: '9px', border: 'none', background: '#2563eb', color: '#fff', fontWeight: 700, fontSize: '0.8rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6 }}
          >
            <Send size={14} /> Submit Start Shift (Meter Photos)
          </button>
          <button
            type="button"
            disabled={saving || Boolean(uploadingSlot)}
            onClick={() => handleSubmit('submit_end')}
            style={{ padding: '0.55rem 1.05rem', borderRadius: '9px', border: 'none', background: 'linear-gradient(135deg, #16a34a, #15803d)', color: '#fff', fontWeight: 800, fontSize: '0.8rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6 }}
          >
            <CheckCircle2 size={14} /> Close Shift &amp; Post to Group
          </button>
        </div>
      </div>

      {/* SECTION 6: RECENT SHIFT CHECKLISTS & ELECTRICITY HISTORY */}
      {history.length > 0 && (
        <div className="glass-panel" style={{ padding: '1rem', display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
          <div style={{ fontSize: '0.84rem', fontWeight: 800, color: '#cbd5e1' }}>RECENT SHIFT CHECKLISTS &amp; METER LOG</div>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.76rem' }}>
              <thead>
                <tr style={{ color: '#94a3b8', borderBottom: '1px solid rgba(148,163,184,0.2)' }}>
                  <th style={{ textAlign: 'left', padding: '6px' }}>Date</th>
                  <th style={{ textAlign: 'left', padding: '6px' }}>Shift</th>
                  <th style={{ textAlign: 'left', padding: '6px' }}>Operator</th>
                  <th style={{ textAlign: 'right', padding: '6px' }}>GRANDO kWh</th>
                  <th style={{ textAlign: 'right', padding: '6px' }}>PRINTDOT kWh</th>
                  <th style={{ textAlign: 'right', padding: '6px' }}>Output</th>
                  <th style={{ textAlign: 'center', padding: '6px' }}>Photos</th>
                  <th style={{ textAlign: 'center', padding: '6px' }}>Status</th>
                </tr>
              </thead>
              <tbody>
                {history.map((row) => {
                  const photoCount = [
                    row.electricity?.grando?.startPhotoUrl,
                    row.electricity?.grando?.endPhotoUrl,
                    row.electricity?.printdot?.startPhotoUrl,
                    row.electricity?.printdot?.endPhotoUrl,
                    row.printdotChecks?.inkLock?.photoUrl,
                    row.grandoChecks?.testPrintPhotoUrl,
                    row.printdotChecks?.testPrintPhotoUrl,
                    row.printdotChecks?.negativePressurePhotoUrl,
                  ].filter(Boolean).length;
                  return (
                    <tr
                      key={row._id}
                      onClick={() => {
                        setSelectedDate(row.date);
                        setSelectedShift(row.shift);
                      }}
                      style={{ borderBottom: '1px solid rgba(148,163,184,0.1)', cursor: 'pointer' }}
                    >
                      <td style={{ padding: '6px', color: '#f8fafc', fontWeight: 700 }}>{row.date}</td>
                      <td style={{ padding: '6px', color: '#cbd5e1' }}>{row.shift}</td>
                      <td style={{ padding: '6px', color: '#cbd5e1' }}>{row.operatorName || '-'}</td>
                      <td style={{ padding: '6px', textAlign: 'right', color: '#38bdf8', fontWeight: 700 }}>{row.electricity?.grando?.unitsUsed || 0}</td>
                      <td style={{ padding: '6px', textAlign: 'right', color: '#c084fc', fontWeight: 700 }}>{row.electricity?.printdot?.unitsUsed || 0}</td>
                      <td style={{ padding: '6px', textAlign: 'right', color: '#4ade80', fontWeight: 700 }}>{Number(row.production?.combinedTotalMtr || 0).toFixed(1)}m</td>
                      <td style={{ padding: '6px', textAlign: 'center', color: '#fbbf24' }}>
                        <ImageIcon size={12} style={{ display: 'inline', marginRight: 3 }} />{photoCount}
                      </td>
                      <td style={{ padding: '6px', textAlign: 'center' }}>
                        <span style={{ fontSize: '0.68rem', fontWeight: 800, color: row.stage === 'completed' ? '#4ade80' : '#38bdf8' }}>
                          {row.stage === 'completed' ? 'Done' : row.stage === 'start_submitted' ? 'Active' : 'Draft'}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

export default PrintShiftChecklistPanel;
