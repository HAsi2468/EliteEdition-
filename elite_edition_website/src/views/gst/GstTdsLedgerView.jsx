import React from 'react';
import { FileSpreadsheet } from 'lucide-react';
import { fmtINR, fmtNum } from '../../models/gstAnalysis.model';
import GstPaginationBar from './GstPaginationBar';

/** TDS Receivable & Withheld Register view with Excel export and pagination. */
export default function GstTdsLedgerView({
  tdsLedger,
  page,
  pageSize,
  onPageChange,
  onExportExcel
}) {
  const visibleRows = tdsLedger.slice((page - 1) * pageSize, page * pageSize);

  return (
    <div
      style={{
        background: 'var(--bg-card, #ffffff)',
        border: '1px solid var(--border-color, #e2e8f0)',
        borderRadius: '12px',
        padding: '1.25rem',
        boxShadow: '0 2px 8px rgba(0,0,0,0.03)',
        color: 'var(--text-primary, #0f172a)'
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.5rem' }}>
        <div>
          <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 800, color: 'var(--text-primary, #0f172a)' }}>
            TDS List (Tax Cut Details)
          </h3>
          <div style={{ fontSize: '0.78rem', color: 'var(--text-muted, #64748b)' }}>
            TDS cut by customers (credit for you) and TDS cut from vendor payments (to pay to govt)
          </div>
        </div>

        <button
          type="button"
          onClick={() => onExportExcel('tds')}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '5px',
            padding: '6px 12px',
            fontSize: '0.78rem',
            fontWeight: 700,
            color: '#2563eb',
            background: '#eff6ff',
            border: '1px solid #bfdbfe',
            borderRadius: '6px',
            cursor: 'pointer'
          }}
        >
          <FileSpreadsheet size={13} /> Download TDS List (Excel)
        </button>
      </div>

      <div style={{ overflowX: 'auto', WebkitOverflowScrolling: 'touch', maxWidth: '100%' }}>
        <table style={{ width: '100%', minWidth: '950px', borderCollapse: 'collapse', fontSize: '0.8rem' }}>
          <thead>
            <tr style={{ background: 'var(--bg-th, #f8fafc)', borderBottom: '2px solid var(--border-color, #e2e8f0)', color: 'var(--text-secondary, #475569)' }}>
              <th style={{ textAlign: 'left', padding: '9px 10px', fontWeight: 800 }}>Type</th>
              <th style={{ textAlign: 'left', padding: '9px 10px', fontWeight: 800 }}>Bill / Ref #</th>
              <th style={{ textAlign: 'left', padding: '9px 10px', fontWeight: 800 }}>Date</th>
              <th style={{ textAlign: 'left', padding: '9px 10px', fontWeight: 800 }}>Party Name</th>
              <th style={{ textAlign: 'left', padding: '9px 10px', fontWeight: 800 }}>GST / PAN Number</th>
              <th style={{ textAlign: 'center', padding: '9px 10px', fontWeight: 800 }}>TDS Section</th>
              <th style={{ textAlign: 'center', padding: '9px 10px', fontWeight: 800 }}>TDS %</th>
              <th style={{ textAlign: 'right', padding: '9px 10px', fontWeight: 800 }}>Amount (Without Tax) (₹)</th>
              <th style={{ textAlign: 'right', padding: '9px 10px', fontWeight: 800 }}>Total Bill (₹)</th>
              <th style={{ textAlign: 'right', padding: '9px 10px', fontWeight: 800, color: '#2563eb' }}>TDS Amount (₹)</th>
              <th style={{ textAlign: 'center', padding: '9px 10px', fontWeight: 800 }}>Status</th>
            </tr>
          </thead>
          <tbody>
            {tdsLedger.length === 0 ? (
              <tr>
                <td colSpan={11} style={{ textAlign: 'center', padding: '2.5rem', color: 'var(--text-muted, #94a3b8)' }}>
                  No TDS entries found for this period.
                </td>
              </tr>
            ) : (
              visibleRows.map((t, idx) => (
                <tr
                  key={`${t.docNo}-${idx}`}
                  style={{ borderBottom: '1px solid var(--border-light, #f1f5f9)', transition: 'background 0.15s ease' }}
                  onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--bg-hover, #f8fafc)')}
                  onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
                >
                  <td style={{ padding: '8px 10px' }}>
                    <span
                      style={{
                        fontSize: '0.72rem',
                        fontWeight: 800,
                        padding: '3px 8px',
                        borderRadius: '12px',
                        background: t.type === 'RECEIVABLE' ? '#eff6ff' : '#fffbeb',
                        color: t.type === 'RECEIVABLE' ? '#1e40af' : '#b45309',
                        border: `1px solid ${t.type === 'RECEIVABLE' ? '#bfdbfe' : '#fde68a'}`
                      }}
                    >
                      {t.type === 'RECEIVABLE' ? '📥 Cut by Customer' : '📤 Cut from Vendor'}
                    </span>
                  </td>
                  <td style={{ padding: '8px 10px', fontWeight: 800, color: '#4f46e5' }}>{t.docNo}</td>
                  <td style={{ padding: '8px 10px', color: 'var(--text-muted, #64748b)' }}>{t.docDate}</td>
                  <td style={{ padding: '8px 10px', fontWeight: 700, color: 'var(--text-primary, #1e293b)' }}>{t.partyName}</td>
                  <td style={{ padding: '8px 10px', fontFamily: 'monospace', fontSize: '0.74rem' }}>{t.gstin || '-'}</td>
                  <td style={{ padding: '8px 10px', textAlign: 'center' }}>
                    <span style={{ fontSize: '0.72rem', padding: '2px 6px', background: '#f1f5f9', color: '#334155', borderRadius: '4px', fontWeight: 800 }}>
                      {t.section}
                    </span>
                  </td>
                  <td style={{ padding: '8px 10px', textAlign: 'center', fontWeight: 700 }}>{t.rate ? `${t.rate}%` : '-'}</td>
                  <td style={{ padding: '8px 10px', textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{fmtNum(t.taxableAmount)}</td>
                  <td style={{ padding: '8px 10px', textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{fmtNum(t.grossAmount)}</td>
                  <td style={{ padding: '8px 10px', textAlign: 'right', fontWeight: 900, color: t.type === 'RECEIVABLE' ? '#2563eb' : '#d97706', fontVariantNumeric: 'tabular-nums', fontSize: '0.88rem' }}>
                    {fmtINR(t.tdsAmount)}
                  </td>
                  <td style={{ padding: '8px 10px', textAlign: 'center' }}>
                    <span style={{ fontSize: '0.72rem', color: t.type === 'RECEIVABLE' ? '#166534' : '#92400e', fontWeight: 600 }}>
                      {t.status}
                    </span>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <GstPaginationBar page={page} pageSize={pageSize} totalCount={tdsLedger.length} onPageChange={onPageChange} />
    </div>
  );
}
