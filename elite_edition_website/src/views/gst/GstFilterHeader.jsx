import React from 'react';
import {
  Calculator,
  FileSpreadsheet,
  Printer,
  RefreshCw,
  Search,
  Calendar
} from 'lucide-react';
import DateRangePicker from '../../components/DateRangePicker';

/** Pure View component for GST Summary header controls, period selector, search, and B2B/B2C chips. */
export default function GstFilterHeader({
  companyEntity,
  state,
  computed,
  actions,
  refreshData
}) {
  const {
    datePreset,
    customStart,
    customEnd,
    searchQuery,
    partyTypeFilter,
    isExporting
  } = state;

  const {
    dateRange,
    parsedInvoicesCount,
    parsedPurchasesCount,
    filteredInvoices,
    filteredPurchases,
    tdsLedger
  } = computed;

  return (
    <div
      style={{
        background: 'var(--bg-card, #ffffff)',
        border: '1px solid var(--border-light, #e2e8f0)',
        borderRadius: '14px',
        padding: '1.2rem 1.4rem',
        boxShadow: '0 4px 16px rgba(0,0,0,0.03)',
        display: 'flex',
        flexDirection: 'column',
        gap: '1rem'
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
          <div
            style={{
              background: 'linear-gradient(135deg, #4f46e5, #3b82f6)',
              color: '#ffffff',
              borderRadius: '10px',
              width: '38px',
              height: '38px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              boxShadow: '0 4px 10px rgba(79, 70, 229, 0.25)'
            }}
          >
            <Calculator size={20} />
          </div>
          <div>
            <h2 style={{ margin: 0, fontSize: '1.25rem', fontWeight: 900, color: 'var(--text-primary, #0f172a)' }}>
              GST Summary
            </h2>
            <div style={{ fontSize: '0.78rem', color: 'var(--text-muted, #64748b)', fontWeight: 500 }}>
              Sales GST, Purchase GST Credit, and TDS Details
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
          {refreshData && (
            <button
              type="button"
              onClick={refreshData}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
                padding: '7px 12px',
                fontSize: '0.8rem',
                fontWeight: 700,
                color: '#475569',
                background: '#f8fafc',
                border: '1px solid #cbd5e1',
                borderRadius: '8px',
                cursor: 'pointer'
              }}
              title="Reload Latest Invoices & Purchases"
            >
              <RefreshCw size={14} /> Refresh
            </button>
          )}

          <button
            type="button"
            onClick={actions.printReport}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '5px',
              padding: '7px 12px',
              fontSize: '0.8rem',
              fontWeight: 700,
              color: '#475569',
              background: '#f8fafc',
              border: '1px solid #cbd5e1',
              borderRadius: '8px',
              cursor: 'pointer'
            }}
            title="Print Summary Report"
          >
            <Printer size={14} /> Print
          </button>

          <button
            type="button"
            disabled={isExporting}
            onClick={() => actions.exportExcel('comprehensive')}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '7px 14px',
              fontSize: '0.82rem',
              fontWeight: 800,
              color: '#ffffff',
              background: 'linear-gradient(135deg, #059669, #10b981)',
              border: 'none',
              borderRadius: '8px',
              boxShadow: '0 3px 8px rgba(16, 185, 129, 0.25)',
              cursor: isExporting ? 'not-allowed' : 'pointer'
            }}
            title="Download Complete GST & TDS Excel File"
          >
            <FileSpreadsheet size={15} />
            {isExporting ? 'Exporting...' : 'Download Excel'}
          </button>
        </div>
      </div>

      {/* Filter Controls Row */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '0.85rem',
          paddingTop: '0.75rem',
          borderTop: '1px solid var(--border-light, #f1f5f9)'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.82rem', fontWeight: 700, color: '#475569' }}>
            <Calendar size={15} color="#4f46e5" />
            <span>Period:</span>
          </div>
          <DateRangePicker
            preset={datePreset}
            onChange={actions.handleDatePickerChange}
            customStart={customStart}
            customEnd={customEnd}
            onCustomChange={actions.handleCustomDateChange}
          />
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
          <span style={{ fontSize: '0.8rem', fontWeight: 700, color: '#64748b' }}>Company:</span>
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '5px',
              padding: '4px 12px',
              fontSize: '0.82rem',
              fontWeight: 800,
              borderRadius: '20px',
              background: 'rgba(79, 70, 229, 0.08)',
              color: '#4f46e5',
              border: '1.5px solid #c7d2fe'
            }}
          >
            🏢 {companyEntity || 'Elite Digital Prints'}
          </span>
        </div>

        <div style={{ position: 'relative', minWidth: '220px', flex: '1 1 auto', maxWidth: '360px' }}>
          <Search size={14} color="#94a3b8" style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)' }} />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => actions.setSearchQuery(e.target.value)}
            placeholder="Search by party, GSTIN, invoice #, section..."
            style={{
              width: '100%',
              padding: '6px 10px 6px 30px',
              fontSize: '0.8rem',
              border: '1px solid #cbd5e1',
              borderRadius: '8px',
              outline: 'none',
              background: '#f8fafc',
              color: '#1e293b'
            }}
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => actions.setSearchQuery('')}
              style={{ position: 'absolute', right: '8px', top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer', fontSize: '0.9rem' }}
            >
              ✕
            </button>
          )}
        </div>
      </div>

      {/* Active Filter Chips Bar */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem', fontSize: '0.76rem', color: '#64748b' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
          <span>Period: <strong>{dateRange.labelText}</strong></span>
          <span>•</span>
          <span>Sales Bills: <strong>{filteredInvoices.length}</strong> (of {parsedInvoicesCount})</span>
          <span>•</span>
          <span>Purchase Bills: <strong>{filteredPurchases.length}</strong> (of {parsedPurchasesCount})</span>
          <span>•</span>
          <span>TDS Entries: <strong>{tdsLedger.length}</strong></span>
        </div>

        <div
          className="horizontal-scroll-tabs"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.4rem',
            overflowX: 'auto',
            WebkitOverflowScrolling: 'touch',
            flexWrap: 'nowrap',
            maxWidth: '100%',
            scrollbarWidth: 'none'
          }}
        >
          <span style={{ fontWeight: 600, flexShrink: 0 }}>Type:</span>
          {[
            { id: 'ALL', label: 'All' },
            { id: 'B2B', label: 'With GST Number' },
            { id: 'B2C', label: 'Without GST Number' }
          ].map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => actions.setPartyTypeFilter(p.id)}
              style={{
                padding: '3px 10px',
                borderRadius: '6px',
                border: partyTypeFilter === p.id ? '1px solid #6366f1' : '1px solid #e2e8f0',
                background: partyTypeFilter === p.id ? '#eef2ff' : '#ffffff',
                color: partyTypeFilter === p.id ? '#4f46e5' : '#64748b',
                fontSize: '0.74rem',
                fontWeight: 700,
                cursor: 'pointer',
                flexShrink: 0,
                flex: '0 0 auto',
                whiteSpace: 'nowrap'
              }}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
