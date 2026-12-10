import React from 'react';
import { FileSpreadsheet } from 'lucide-react';
import { fmtNum } from '../../models/gstAnalysis.model';
import GstPaginationBar from './GstPaginationBar';

/** Inward Purchase Register (GSTR-2B / ITC) view with Excel export and pagination. */
export default function GstInwardPurchasesView({
  filteredPurchases,
  page,
  pageSize,
  onPageChange,
  onExportExcel,
  onViewPurchase
}) {
  const visibleRows = filteredPurchases.slice((page - 1) * pageSize, page * pageSize);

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
            Purchase Bills List (Purchases & GST Credit)
          </h3>
          <div style={{ fontSize: '0.78rem', color: 'var(--text-muted, #64748b)' }}>
            All purchase bills from vendors with GST credit and TDS ({filteredPurchases.length})
          </div>
        </div>

        <button
          type="button"
          onClick={() => onExportExcel('inward')}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '5px',
            padding: '6px 12px',
            fontSize: '0.78rem',
            fontWeight: 700,
            color: '#059669',
            background: '#ecfdf5',
            border: '1px solid #a7f3d0',
            borderRadius: '6px',
            cursor: 'pointer'
          }}
        >
          <FileSpreadsheet size={13} /> Download Purchase GST (Excel)
        </button>
      </div>

      <div style={{ overflowX: 'auto', WebkitOverflowScrolling: 'touch', maxWidth: '100%' }}>
        <table style={{ width: '100%', minWidth: '950px', borderCollapse: 'collapse', fontSize: '0.8rem' }}>
          <thead>
            <tr style={{ background: 'var(--bg-th, #f8fafc)', borderBottom: '2px solid var(--border-color, #e2e8f0)', color: 'var(--text-secondary, #475569)' }}>
              <th style={{ textAlign: 'left', padding: '9px 10px', fontWeight: 800 }}>Purchase # / Bill #</th>
              <th style={{ textAlign: 'left', padding: '9px 10px', fontWeight: 800 }}>Bill Date</th>
              <th style={{ textAlign: 'left', padding: '9px 10px', fontWeight: 800 }}>Supplier / Vendor</th>
              <th style={{ textAlign: 'left', padding: '9px 10px', fontWeight: 800 }}>Vendor GST Number</th>
              <th style={{ textAlign: 'right', padding: '9px 10px', fontWeight: 800 }}>Purchase Amount (Without Tax) (₹)</th>
              <th style={{ textAlign: 'center', padding: '9px 10px', fontWeight: 800 }}>GST %</th>
              <th style={{ textAlign: 'right', padding: '9px 10px', fontWeight: 800, color: '#059669' }}>CGST Credit (₹)</th>
              <th style={{ textAlign: 'right', padding: '9px 10px', fontWeight: 800, color: '#059669' }}>SGST Credit (₹)</th>
              <th style={{ textAlign: 'right', padding: '9px 10px', fontWeight: 800, color: '#059669' }}>IGST Credit (₹)</th>
              <th style={{ textAlign: 'right', padding: '9px 10px', fontWeight: 800, color: '#047857' }}>Total GST Credit (₹)</th>
              <th style={{ textAlign: 'right', padding: '9px 10px', fontWeight: 800, color: '#b45309' }}>TDS Cut (₹)</th>
              <th style={{ textAlign: 'right', padding: '9px 10px', fontWeight: 800 }}>Total Bill Amount (₹)</th>
              <th style={{ textAlign: 'center', padding: '9px 10px', fontWeight: 800 }}>View</th>
            </tr>
          </thead>
          <tbody>
            {filteredPurchases.length === 0 ? (
              <tr>
                <td colSpan={13} style={{ textAlign: 'center', padding: '2.5rem', color: '#94a3b8' }}>
                  No purchase bills found for this period.
                </td>
              </tr>
            ) : (
              visibleRows.map((pur) => (
                <tr
                  key={pur.id}
                  style={{ borderBottom: '1px solid var(--border-light, #f1f5f9)', transition: 'background 0.15s ease' }}
                  onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--bg-hover, #f8fafc)')}
                  onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
                >
                  <td style={{ padding: '8px 10px', fontWeight: 800, color: '#0284c7' }}>
                    {pur.purchaseNo}
                    {pur.billNo !== '-' && (
                      <div style={{ fontSize: '0.7rem', color: 'var(--text-muted, #64748b)' }}>Bill: {pur.billNo}</div>
                    )}
                  </td>
                  <td style={{ padding: '8px 10px', color: 'var(--text-muted, #64748b)' }}>{pur.dateFormatted}</td>
                  <td style={{ padding: '8px 10px', fontWeight: 700, color: 'var(--text-primary, #1e293b)' }}>
                    {pur.partyName}
                    <div style={{ fontSize: '0.7rem', color: 'var(--text-muted, #94a3b8)' }}>{pur.state}</div>
                  </td>
                  <td style={{ padding: '8px 10px', fontFamily: 'monospace', fontSize: '0.74rem' }}>
                    {pur.gstin ? (
                      <span style={{ color: 'var(--text-primary, #0f172a)', fontWeight: 600 }}>{pur.gstin}</span>
                    ) : (
                      <span style={{ color: 'var(--text-muted, #94a3b8)', fontStyle: 'italic' }}>Unregistered</span>
                    )}
                  </td>
                  <td style={{ padding: '8px 10px', textAlign: 'right', fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>{fmtNum(pur.taxable)}</td>
                  <td style={{ padding: '8px 10px', textAlign: 'center' }}>
                    <span style={{ fontSize: '0.72rem', padding: '2px 6px', background: '#ecfdf5', color: '#059669', borderRadius: '4px', fontWeight: 700 }}>
                      {pur.gstRate}%
                    </span>
                  </td>
                  <td style={{ padding: '8px 10px', textAlign: 'right', color: '#059669', fontVariantNumeric: 'tabular-nums' }}>{pur.cgst > 0 ? fmtNum(pur.cgst) : '-'}</td>
                  <td style={{ padding: '8px 10px', textAlign: 'right', color: '#059669', fontVariantNumeric: 'tabular-nums' }}>{pur.sgst > 0 ? fmtNum(pur.sgst) : '-'}</td>
                  <td style={{ padding: '8px 10px', textAlign: 'right', color: '#059669', fontVariantNumeric: 'tabular-nums' }}>{pur.igst > 0 ? fmtNum(pur.igst) : '-'}</td>
                  <td style={{ padding: '8px 10px', textAlign: 'right', fontWeight: 800, color: '#047857', fontVariantNumeric: 'tabular-nums' }}>{fmtNum(pur.totalTax)}</td>
                  <td style={{ padding: '8px 10px', textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                    {pur.tdsAmount > 0 ? (
                      <div>
                        <span style={{ color: '#b45309', fontWeight: 800 }}>- {fmtNum(pur.tdsAmount)}</span>
                        <div style={{ fontSize: '0.68rem', color: '#64748b' }}>{pur.tdsSection}</div>
                      </div>
                    ) : (
                      <span style={{ color: '#94a3b8' }}>-</span>
                    )}
                  </td>
                  <td style={{ padding: '8px 10px', textAlign: 'right', fontWeight: 800, color: '#0f172a', fontVariantNumeric: 'tabular-nums' }}>{fmtNum(pur.grandTotal)}</td>
                  <td style={{ padding: '8px 10px', textAlign: 'center' }}>
                    {onViewPurchase && (
                      <button
                        type="button"
                        onClick={() => onViewPurchase(pur._raw)}
                        style={{
                          padding: '4px 8px',
                          fontSize: '0.72rem',
                          fontWeight: 700,
                          color: '#0284c7',
                          background: '#f0f9ff',
                          border: '1px solid #bae6fd',
                          borderRadius: '6px',
                          cursor: 'pointer'
                        }}
                        title="View Purchase Bill"
                      >
                        View
                      </button>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <GstPaginationBar page={page} pageSize={pageSize} totalCount={filteredPurchases.length} onPageChange={onPageChange} />
    </div>
  );
}
