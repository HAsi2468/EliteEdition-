import React, { useState, useEffect, useRef, useCallback } from 'react';
import ReactDOM from 'react-dom';
import { Calendar, ChevronDown } from 'lucide-react';

export const PRESET_OPTIONS = [
  { id: 'today', name: 'Today' },
  { id: 'yesterday', name: 'Yesterday' },
  { id: 'this_week', name: 'This Week' },
  { id: 'last_week', name: 'Last Week' },
  { id: 'last_7_days', name: 'Last 7 Days' },
  { id: 'this_month', name: 'This Month' },
  { id: 'previous_month', name: 'Previous Month' },
  { id: 'last_30_days', name: 'Last 30 Days' },
  { id: 'this_quarter', name: 'This Quarter' },
  { id: 'previous_quarter', name: 'Previous Quarter' },
  { id: 'current_fiscal_year', name: 'Current Fiscal Year' },
  { id: 'previous_fiscal_year', name: 'Previous Fiscal Year' },
  { id: 'last_365_days', name: 'Last 365 Days' },
  { id: 'all', name: 'All Time' },
  { id: 'custom', name: 'Custom Range' }
];
export const DATE_PRESETS = PRESET_OPTIONS;

export function getDatePresetRange(preset, customStart = '', customEnd = '') {
  const now = new Date();
  let start = null;
  let end = null;
  let labelText = '';

  const formatDate = (d) => {
    if (!d) return '';
    const day = String(d.getDate()).padStart(2, '0');
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const month = months[d.getMonth()];
    const year = d.getFullYear();
    return `${day} ${month} ${year}`;
  };

  const toYMD = (d) => {
    if (!d) return '';
    const yr = d.getFullYear();
    const mo = String(d.getMonth() + 1).padStart(2, '0');
    const dy = String(d.getDate()).padStart(2, '0');
    return `${yr}-${mo}-${dy}`;
  };

  switch (preset) {
    case 'today': {
      start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0);
      end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59);
      labelText = `${formatDate(start)} - ${formatDate(end)}`;
      break;
    }
    case 'yesterday': {
      const y = new Date(now);
      y.setDate(now.getDate() - 1);
      start = new Date(y.getFullYear(), y.getMonth(), y.getDate(), 0, 0, 0);
      end = new Date(y.getFullYear(), y.getMonth(), y.getDate(), 23, 59, 59);
      labelText = `${formatDate(start)} - ${formatDate(end)}`;
      break;
    }
    case 'this_week': {
      const dayOfWeek = now.getDay();
      const distToMonday = (dayOfWeek + 6) % 7;
      start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - distToMonday, 0, 0, 0);
      const sun = new Date(start);
      sun.setDate(start.getDate() + 6);
      end = new Date(sun.getFullYear(), sun.getMonth(), sun.getDate(), 23, 59, 59);
      labelText = `${formatDate(start)} - ${formatDate(end)}`;
      break;
    }
    case 'last_week': {
      const dayOfWeek = now.getDay();
      const distToMonday = (dayOfWeek + 6) % 7;
      const prevMon = new Date(now.getFullYear(), now.getMonth(), now.getDate() - distToMonday - 7, 0, 0, 0);
      start = prevMon;
      const prevSun = new Date(prevMon);
      prevSun.setDate(prevMon.getDate() + 6);
      end = new Date(prevSun.getFullYear(), prevSun.getMonth(), prevSun.getDate(), 23, 59, 59);
      labelText = `${formatDate(start)} - ${formatDate(end)}`;
      break;
    }
    case 'last_7_days': {
      const d7 = new Date(now);
      d7.setDate(now.getDate() - 6);
      start = new Date(d7.getFullYear(), d7.getMonth(), d7.getDate(), 0, 0, 0);
      end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59);
      labelText = `${formatDate(start)} - ${formatDate(end)}`;
      break;
    }
    case 'this_month': {
      start = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0);
      end = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59);
      labelText = `${formatDate(start)} - ${formatDate(end)}`;
      break;
    }
    case 'previous_month': {
      start = new Date(now.getFullYear(), now.getMonth() - 1, 1, 0, 0, 0);
      end = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59);
      labelText = `${formatDate(start)} - ${formatDate(end)}`;
      break;
    }
    case 'last_30_days': {
      const d30 = new Date(now);
      d30.setDate(now.getDate() - 29);
      start = new Date(d30.getFullYear(), d30.getMonth(), d30.getDate(), 0, 0, 0);
      end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59);
      labelText = `${formatDate(start)} - ${formatDate(end)}`;
      break;
    }
    case 'this_quarter': {
      const m = now.getMonth();
      const qStartMonth = Math.floor(m / 3) * 3;
      start = new Date(now.getFullYear(), qStartMonth, 1, 0, 0, 0);
      end = new Date(now.getFullYear(), qStartMonth + 3, 0, 23, 59, 59);
      labelText = `${formatDate(start)} - ${formatDate(end)}`;
      break;
    }
    case 'previous_quarter': {
      const m = now.getMonth();
      const qStartMonth = Math.floor(m / 3) * 3 - 3;
      start = new Date(now.getFullYear(), qStartMonth, 1, 0, 0, 0);
      end = new Date(now.getFullYear(), qStartMonth + 3, 0, 23, 59, 59);
      labelText = `${formatDate(start)} - ${formatDate(end)}`;
      break;
    }
    case 'current_fiscal_year': {
      const yr = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
      start = new Date(yr, 3, 1, 0, 0, 0);
      end = new Date(yr + 1, 2, 31, 23, 59, 59);
      labelText = `${formatDate(start)} - ${formatDate(end)}`;
      break;
    }
    case 'previous_fiscal_year': {
      const yr = (now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1) - 1;
      start = new Date(yr, 3, 1, 0, 0, 0);
      end = new Date(yr + 1, 2, 31, 23, 59, 59);
      labelText = `${formatDate(start)} - ${formatDate(end)}`;
      break;
    }
    case 'last_365_days': {
      const d365 = new Date(now);
      d365.setDate(now.getDate() - 364);
      start = new Date(d365.getFullYear(), d365.getMonth(), d365.getDate(), 0, 0, 0);
      end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59);
      labelText = `${formatDate(start)} - ${formatDate(end)}`;
      break;
    }
    case 'custom': {
      const parseCustomBoundary = (val, isEnd = false) => {
        if (!val) return null;
        if (val instanceof Date) return isNaN(val.getTime()) ? null : val;
        const str = String(val).trim().split('T')[0];
        const ymd = str.match(/^(\d{4})[-\/](\d{1,2})[-\/](\d{1,2})$/);
        if (ymd) {
          const yr = parseInt(ymd[1], 10);
          const mo = parseInt(ymd[2], 10) - 1;
          const dy = parseInt(ymd[3], 10);
          return isEnd ? new Date(yr, mo, dy, 23, 59, 59, 999) : new Date(yr, mo, dy, 0, 0, 0, 0);
        }
        const dmy = str.match(/^(\d{1,2})[-\/](\d{1,2})[-\/](\d{4})$/);
        if (dmy) {
          const dy = parseInt(dmy[1], 10);
          const mo = parseInt(dmy[2], 10) - 1;
          const yr = parseInt(dmy[3], 10);
          return isEnd ? new Date(yr, mo, dy, 23, 59, 59, 999) : new Date(yr, mo, dy, 0, 0, 0, 0);
        }
        const d = new Date(val);
        return isNaN(d.getTime()) ? null : d;
      };

      start = parseCustomBoundary(customStart, false);
      end = parseCustomBoundary(customEnd, true);

      if (start && end && start > end) {
        return {
          start: null,
          end: null,
          invalidRange: true,
          labelText: 'Invalid range (From > To)'
        };
      }

      if (start && end) {
        labelText = `${formatDate(start)} - ${formatDate(end)}`;
      } else if (start) {
        labelText = `From ${formatDate(start)}`;
      } else if (end) {
        labelText = `Until ${formatDate(end)}`;
      } else {
        labelText = 'Custom Range';
      }
      break;
    }
    case 'all':
    default: {
      start = null;
      end = null;
      labelText = 'All Time Records';
      break;
    }
  }

  const dateStart = start ? toYMD(start) : '';
  const dateEnd = end ? toYMD(end) : '';

  return { start, end, dateStart, dateEnd, labelText };
}

export default function DateRangePicker({
  preset,
  datePreset,
  onChange,
  setDatePreset,
  customStart,
  customDateStart,
  customEnd,
  customDateEnd,
  onCustomChange,
  setCustomDateStart,
  setCustomDateEnd,
  theme = 'light', // 'light' (default white style) | 'dark'
  align = 'auto',  // 'auto' | 'left' | 'right'
  style = {},
  buttonStyle = {}
}) {
  const effectivePreset = datePreset !== undefined ? datePreset : (preset !== undefined ? preset : 'this_month');
  const effectiveCustomStart = customDateStart !== undefined ? customDateStart : (customStart !== undefined ? customStart : '');
  const effectiveCustomEnd = customDateEnd !== undefined ? customDateEnd : (customEnd !== undefined ? customEnd : '');

  const [isOpen, setIsOpen] = useState(false);
  const [localCustomStart, setLocalCustomStart] = useState(effectiveCustomStart);
  const [localCustomEnd, setLocalCustomEnd] = useState(effectiveCustomEnd);
  const [selectedPresetId, setSelectedPresetId] = useState(effectivePreset);
  const [customDateError, setCustomDateError] = useState('');
  const [popoverPos, setPopoverPos] = useState({ top: 0, left: 0, width: 360 });

  const containerRef = useRef(null);
  const buttonRef = useRef(null);
  const popoverRef = useRef(null);

  useEffect(() => {
    setLocalCustomStart(effectiveCustomStart);
  }, [effectiveCustomStart]);

  useEffect(() => {
    setLocalCustomEnd(effectiveCustomEnd);
  }, [effectiveCustomEnd]);

  useEffect(() => {
    setSelectedPresetId(effectivePreset);
  }, [effectivePreset]);

  // Recalculate popover position to float above/below smartly without clipping
  const updatePosition = useCallback(() => {
    if (buttonRef.current) {
      const rect = buttonRef.current.getBoundingClientRect();
      const popoverWidth = Math.min(360, window.innerWidth - 24);
      const popoverHeight = 420;
      const windowHeight = window.innerHeight;
      const windowWidth = window.innerWidth;

      // Vertical position calculation (open downward unless close to bottom)
      let top = rect.bottom + 6;
      if (top + popoverHeight > windowHeight - 12 && rect.top > popoverHeight + 12) {
        top = Math.max(12, rect.top - popoverHeight - 6);
      }

      // Horizontal position calculation (smart left/right alignment)
      let left = rect.left;
      if (align === 'right' || (rect.left + popoverWidth > windowWidth - 12)) {
        left = Math.max(12, rect.right - popoverWidth);
      }

      setPopoverPos({
        top,
        left,
        width: popoverWidth
      });
    }
  }, [align]);

  useEffect(() => {
    if (isOpen) {
      updatePosition();
      const handleScrollOrResize = () => updatePosition();
      window.addEventListener('scroll', handleScrollOrResize, true);
      window.addEventListener('resize', handleScrollOrResize);
      return () => {
        window.removeEventListener('scroll', handleScrollOrResize, true);
        window.removeEventListener('resize', handleScrollOrResize);
      };
    }
  }, [isOpen, updatePosition]);

  // Close dropdown on outside click
  useEffect(() => {
    function handleClickOutside(event) {
      if (
        containerRef.current && !containerRef.current.contains(event.target) &&
        popoverRef.current && !popoverRef.current.contains(event.target)
      ) {
        setIsOpen(false);
      }
    }
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      return () => document.removeEventListener('mousedown', handleClickOutside);
    }
  }, [isOpen]);

  const activeRange = getDatePresetRange(effectivePreset, localCustomStart, localCustomEnd);
  const activePresetObj = PRESET_OPTIONS.find(p => p.id === effectivePreset) || PRESET_OPTIONS[5];

  const handleSelectPreset = (optId) => {
    setSelectedPresetId(optId);
    if (optId === 'custom') {
      const range = getDatePresetRange('custom', localCustomStart, localCustomEnd);
      if (setDatePreset) setDatePreset('custom');
      if (onChange) {
        onChange({ preset: 'custom', ...range });
      }
      return;
    }

    const range = getDatePresetRange(optId, '', '');
    if (setDatePreset) setDatePreset(optId);
    if (setCustomDateStart) setCustomDateStart('');
    if (setCustomDateEnd) setCustomDateEnd('');
    if (onChange) {
      onChange({ preset: optId, ...range });
    }
    setIsOpen(false);
  };

  const handleApplyCustom = () => {
    const range = getDatePresetRange('custom', localCustomStart, localCustomEnd);
    if (range?.invalidRange) {
      setCustomDateError('End date cannot be earlier than Start date. Please fix the dates before applying.');
      return;
    }
    setCustomDateError('');
    if (onCustomChange) {
      onCustomChange(localCustomStart, localCustomEnd);
    }
    if (setCustomDateStart) setCustomDateStart(localCustomStart);
    if (setCustomDateEnd) setCustomDateEnd(localCustomEnd);
    if (setDatePreset) setDatePreset('custom');
    if (onChange) {
      onChange({ preset: 'custom', ...range });
    }
    setIsOpen(false);
  };

  const isCustomActive = selectedPresetId === 'custom' || effectivePreset === 'custom';

  const popoverMenu = isOpen ? (
    <div
      ref={popoverRef}
      style={{
        position: 'fixed',
        top: `${popoverPos.top}px`,
        left: `${popoverPos.left}px`,
        width: `${popoverPos.width}px`,
        maxHeight: '440px',
        overflowY: 'auto',
        background: 'rgba(15, 23, 42, 0.95)',
        backdropFilter: 'blur(16px)',
        WebkitBackdropFilter: 'blur(16px)',
        color: '#ffffff',
        borderRadius: '12px',
        boxShadow: '0 20px 45px rgba(0, 0, 0, 0.5), 0 0 0 1px rgba(255, 255, 255, 0.12)',
        border: '1px solid rgba(255, 255, 255, 0.18)',
        zIndex: 999999,
        padding: '0.35rem 0',
        animation: 'fadeIn 0.15s ease-out'
      }}
    >
      {PRESET_OPTIONS.map(opt => {
        const rangeInfo = getDatePresetRange(opt.id, localCustomStart, localCustomEnd);
        const isSelected = effectivePreset === opt.id || selectedPresetId === opt.id;
        return (
          <div
            key={opt.id}
            onClick={() => handleSelectPreset(opt.id)}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.85rem',
              padding: '0.6rem 0.95rem',
              cursor: 'pointer',
              background: isSelected
                ? 'rgba(56, 189, 248, 0.16)'
                : 'transparent',
              borderBottom: '1px solid rgba(255, 255, 255, 0.06)',
              fontSize: '0.82rem',
              transition: 'background 0.15s'
            }}
            onMouseEnter={(e) => {
              if (!isSelected) {
                e.currentTarget.style.background = 'rgba(255, 255, 255, 0.08)';
              }
            }}
            onMouseLeave={(e) => {
              if (!isSelected) {
                e.currentTarget.style.background = 'transparent';
              }
            }}
          >
            <span
              style={{
                fontWeight: isSelected ? 800 : 600,
                color: isSelected
                  ? '#38bdf8'
                  : '#ffffff',
                whiteSpace: 'nowrap'
              }}
            >
              {opt.name}
            </span>
            <span
              style={{
                fontWeight: isSelected ? 700 : 500,
                fontSize: '0.75rem',
                color: isSelected
                  ? '#67e8f9'
                  : 'rgba(255, 255, 255, 0.65)',
                whiteSpace: 'nowrap'
              }}
            >
              {rangeInfo.labelText}
            </span>
          </div>
        );
      })}

      {isCustomActive && (
        <div
          style={{
            padding: '0.75rem 1rem',
            background: 'rgba(255, 255, 255, 0.04)',
            borderTop: '1px solid rgba(255, 255, 255, 0.12)',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.5rem'
          }}
        >
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
            <div>
              <label style={{ fontSize: '0.72rem', color: 'rgba(255, 255, 255, 0.75)', fontWeight: 600 }}>From</label>
              <input
                type="date"
                value={localCustomStart}
                onChange={e => { setLocalCustomStart(e.target.value); setCustomDateError(''); }}
                style={{
                  width: '100%',
                  padding: '0.35rem',
                  fontSize: '0.8rem',
                  background: 'rgba(255, 255, 255, 0.08)',
                  color: '#ffffff',
                  border: customDateError ? '1px solid #ef4444' : '1px solid rgba(255, 255, 255, 0.2)',
                  borderRadius: '6px'
                }}
              />
            </div>
            <div>
              <label style={{ fontSize: '0.72rem', color: 'rgba(255, 255, 255, 0.75)', fontWeight: 600 }}>To</label>
              <input
                type="date"
                value={localCustomEnd}
                onChange={e => { setLocalCustomEnd(e.target.value); setCustomDateError(''); }}
                style={{
                  width: '100%',
                  padding: '0.35rem',
                  fontSize: '0.8rem',
                  background: 'rgba(255, 255, 255, 0.08)',
                  color: '#ffffff',
                  border: customDateError ? '1px solid #ef4444' : '1px solid rgba(255, 255, 255, 0.2)',
                  borderRadius: '6px'
                }}
              />
            </div>
          </div>
          {customDateError && (
            <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#fca5a5', background: 'rgba(239, 68, 68, 0.16)', border: '1px solid rgba(239, 68, 68, 0.35)', borderRadius: '6px', padding: '0.35rem 0.5rem' }}>
              ⚠️ {customDateError}
            </div>
          )}
          <button
            type="button"
            onClick={handleApplyCustom}
            style={{
              padding: '0.45rem',
              background: 'linear-gradient(135deg, #0284c7, #2563eb)',
              color: '#fff',
              border: 'none',
              borderRadius: '6px',
              fontSize: '0.78rem',
              fontWeight: 800,
              cursor: 'pointer',
              boxShadow: '0 4px 12px rgba(2, 132, 199, 0.3)'
            }}
          >
            Apply Custom Range
          </button>
        </div>
      )}
    </div>
  ) : null;

  return (
    <div
      ref={containerRef}
      style={{
        position: 'relative',
        display: 'inline-block',
        ...style
      }}
    >
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        title={activeRange.labelText ? `Active: ${activeRange.labelText}` : activePresetObj.name}
        className="daterange-trigger-btn"
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '0.5rem',
          padding: '0.48rem 0.95rem',
          borderRadius: '8px',
          border: '1px solid rgba(255, 255, 255, 0.16)',
          background: 'rgba(255, 255, 255, 0.08)',
          backdropFilter: 'blur(8px)',
          WebkitBackdropFilter: 'blur(8px)',
          color: '#ffffff',
          fontWeight: 700,
          fontSize: '0.82rem',
          cursor: 'pointer',
          boxShadow: '0 2px 8px rgba(0, 0, 0, 0.25)',
          transition: 'all 0.18s ease',
          whiteSpace: 'nowrap',
          ...buttonStyle
        }}
        onMouseEnter={(e) => {
          e.currentTarget.style.borderColor = 'rgba(56, 189, 248, 0.6)';
          e.currentTarget.style.background = 'rgba(255, 255, 255, 0.14)';
        }}
        onMouseLeave={(e) => {
          e.currentTarget.style.borderColor = 'rgba(255, 255, 255, 0.16)';
          e.currentTarget.style.background = 'rgba(255, 255, 255, 0.08)';
        }}
      >
        <Calendar size={15} color="#38bdf8" />
        <span>{effectivePreset === 'custom' && activeRange.labelText ? activeRange.labelText : activePresetObj.name}</span>
        <ChevronDown size={14} color="rgba(255, 255, 255, 0.7)" style={{ transform: isOpen ? 'rotate(180deg)' : 'none', transition: 'transform 0.15s ease' }} />
      </button>

      {isOpen && typeof document !== 'undefined' && document.body ? ReactDOM.createPortal(popoverMenu, document.body) : null}
    </div>
  );
}

export { default as DateRangePickerWithCompare } from './filters/DateRangePickerWithCompare';
