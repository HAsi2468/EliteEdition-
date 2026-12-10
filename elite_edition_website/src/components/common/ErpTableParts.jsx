import React, { useEffect, useRef } from 'react';

/**
 * ErpTh - Standard ERP Table Header Cell
 * Strictly complies with ERP Data Table Rules:
 * 1. SORTING:
 *    - Every column header must render sort buttons for both Ascending (ASC) and Descending (DESC).
 *    - Never omit sort buttons from any column unless explicitly instructed.
 *    - Maintain sort state using { columnKey: string, order: 'asc' | 'desc' | null }.
 * 3. LAYOUT:
 *    - Use compact ERP-standard cell padding (dense density).
 *    - Ensure sticky table headers (top-0 sticky z-10).
 */
export function ErpTh({
  children,
  columnKey,
  sortState, // { columnKey: string, order: 'asc' | 'desc' | null }
  onSortChange,
  align = 'left',
  width,
  style = {},
  className = '',
  hideSort = false,
  ...rest
}) {
  const isSorted = sortState && sortState.columnKey === columnKey;
  const isAsc = isSorted && sortState.order === 'asc';
  const isDesc = isSorted && sortState.order === 'desc';

  const handleAscClick = (e) => {
    e.stopPropagation();
    if (!onSortChange || !columnKey) return;
    if (isAsc) {
      onSortChange({ columnKey, order: null });
    } else {
      onSortChange({ columnKey, order: 'asc' });
    }
  };

  const handleDescClick = (e) => {
    e.stopPropagation();
    if (!onSortChange || !columnKey) return;
    if (isDesc) {
      onSortChange({ columnKey, order: null });
    } else {
      onSortChange({ columnKey, order: 'desc' });
    }
  };

  const handleHeaderClick = () => {
    if (!onSortChange || !columnKey || hideSort) return;
    if (!isSorted) {
      onSortChange({ columnKey, order: 'asc' });
    } else if (isAsc) {
      onSortChange({ columnKey, order: 'desc' });
    } else {
      onSortChange({ columnKey, order: null });
    }
  };

  const justifyMap = {
    left: 'flex-start',
    center: 'center',
    right: 'flex-end',
  };

  const titleText = typeof children === 'string' ? children : columnKey;

  return (
    <th
      onClick={handleHeaderClick}
      style={{
        position: 'sticky',
        top: 0,
        zIndex: 10,
        padding: '0.45rem 0.65rem',
        fontSize: '0.73rem',
        fontWeight: 700,
        color: isSorted ? 'var(--text-primary, #ffffff)' : 'var(--text-secondary, rgba(255, 255, 255, 0.85))',
        textTransform: 'uppercase',
        letterSpacing: '0.03em',
        background: isSorted ? 'var(--bg-card-hover, rgba(255, 255, 255, 0.14))' : 'var(--bg-th, rgba(15, 23, 42, 0.85))',
        backdropFilter: 'blur(8px)',
        WebkitBackdropFilter: 'blur(8px)',
        borderBottom: isSorted ? '2px solid var(--entity-accent, #38bdf8)' : '1px solid var(--border-color, rgba(255, 255, 255, 0.14))',
        whiteSpace: 'nowrap',
        textAlign: align,
        width,
        cursor: columnKey && !hideSort ? 'pointer' : 'default',
        userSelect: 'none',
        transition: 'background 0.15s ease',
        ...style,
      }}
      className={className}
      {...rest}
    >
      <div
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '0.3rem',
          justifyContent: justifyMap[align] || 'flex-start',
          width: '100%',
        }}
      >
        <span>{children}</span>
        {!hideSort && columnKey && (
          <span
            aria-hidden="true"
            style={{
              display: 'inline-flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '2px',
              marginLeft: '0.25rem',
              width: '10px',
              height: '14px',
              maxHeight: '14px',
              minHeight: '14px',
              lineHeight: 0,
              flexShrink: 0,
              verticalAlign: 'middle',
              userSelect: 'none',
            }}
          >
            <span
              style={{
                boxSizing: 'border-box',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: '10px',
                height: '5px',
                maxHeight: '5px',
                padding: 0,
                margin: 0,
                lineHeight: 0,
                flexShrink: 0,
              }}
            >
              <svg width="8" height="5" viewBox="0 0 8 5" fill="none" style={{ display: 'block' }}>
                <path d="M4 0.5L7.5 4.5H0.5L4 0.5Z" fill={isAsc ? '#2563eb' : '#cbd5e1'} />
              </svg>
            </span>
            <span
              style={{
                boxSizing: 'border-box',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: '10px',
                height: '5px',
                maxHeight: '5px',
                padding: 0,
                margin: 0,
                lineHeight: 0,
                flexShrink: 0,
              }}
            >
              <svg width="8" height="5" viewBox="0 0 8 5" fill="none" style={{ display: 'block' }}>
                <path d="M4 4.5L0.5 0.5H7.5L4 4.5Z" fill={isDesc ? '#2563eb' : '#cbd5e1'} />
              </svg>
            </span>
          </span>
        )}
      </div>
    </th>
  );
}

/**
 * MasterCheckboxTh - Column 0 Master Multi-Select Checkbox
 * Strictly complies with ERP Data Table Rules:
 * 2. SELECTION:
 *    - Column 0 must always be a multi-select checkbox column.
 *    - The header must include a Master Checkbox supporting checked, unchecked, and indeterminate states.
 */
export function MasterCheckboxTh({
  allSelected,
  allChecked,
  checked,
  someSelected,
  indeterminate,
  onToggleAll,
  onChange,
  totalCount,
  style = {},
  title = "Select All Rows",
}) {
  const checkboxRef = useRef(null);
  const isChecked = allSelected !== undefined ? Boolean(allSelected) : (allChecked !== undefined ? Boolean(allChecked) : (checked !== undefined ? Boolean(checked) : false));
  const isIndeterminate = someSelected !== undefined ? Boolean(someSelected) : (indeterminate !== undefined ? Boolean(indeterminate) : false);
  const handleToggle = onToggleAll || onChange;

  useEffect(() => {
    if (checkboxRef.current) {
      checkboxRef.current.indeterminate = Boolean(isIndeterminate && !isChecked);
    }
  }, [isIndeterminate, isChecked]);

  const finalChecked = totalCount !== undefined ? Boolean(isChecked && totalCount > 0) : isChecked;

  return (
    <th
      style={{
        position: 'sticky',
        top: 0,
        zIndex: 10,
        width: '42px',
        padding: '0.45rem 0.5rem',
        textAlign: 'center',
        background: 'var(--bg-th, rgba(15, 23, 42, 0.85))',
        backdropFilter: 'blur(8px)',
        WebkitBackdropFilter: 'blur(8px)',
        borderBottom: '1px solid var(--border-color, rgba(255, 255, 255, 0.14))',
        ...style,
      }}
    >
      <label
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          minWidth: '44px',
          minHeight: '44px',
          margin: '-10px',
          cursor: 'pointer'
        }}
      >
        <input
          ref={checkboxRef}
          type="checkbox"
          checked={finalChecked}
          onChange={handleToggle}
          title={title}
          aria-label={title}
          style={{
            cursor: 'pointer',
            width: '18px',
            height: '18px',
            accentColor: '#2563eb',
          }}
        />
      </label>
    </th>
  );
}

/**
 * RowCheckboxTd - Column 0 Row Multi-Select Checkbox
 */
export function RowCheckboxTd({
  checked,
  onChange,
  style = {},
  title = "Select Row",
}) {
  return (
    <td
      style={{
        width: '42px',
        padding: '0.45rem 0.5rem',
        textAlign: 'center',
        ...style,
      }}
      onClick={(e) => e.stopPropagation()}
    >
      <label
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          minWidth: '44px',
          minHeight: '44px',
          margin: '-10px',
          cursor: 'pointer'
        }}
      >
        <input
          type="checkbox"
          checked={Boolean(checked)}
          onChange={onChange}
          title={title}
          aria-label={title}
          style={{
            cursor: 'pointer',
            width: '18px',
            height: '18px',
            accentColor: '#2563eb',
          }}
        />
      </label>
    </td>
  );
}

/**
 * getRowHighlightStyle - Returns background styling conforming to ERP rules
 * Selected rows must visually highlight using bg-blue-50/50 or equivalent theme style.
 */
export function getRowHighlightStyle(isSelected, baseBg = 'transparent') {
  return isSelected ? 'rgba(59, 130, 246, 0.08)' : baseBg;
}
