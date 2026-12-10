import React from 'react';
import { FileSpreadsheet } from 'lucide-react';
import { fmtNum } from '../../models/gstAnalysis.model';
import GstPaginationBar from './GstPaginationBar';

/** Outward Sales Register (GSTR-1) view with Excel export and pagination. */
export default function GstOutwardSalesView({
  filteredInvoices,
  page,
  pageSize,
  onPageChange,
  onExportExcel,
  onViewInvoice
}) {
  const visibleRows = filteredInvoices.slice((page - 1) * pageSize, page * pageSize);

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
            Sales Bills List (Invoices & Sales GST)
          </h3>
          <div style={{ fontSize: '0.78rem', color: 'var(--text-muted, #64748b)' }}>
            All sales bills in this period with GST and TDS cut by customers ({filteredInvoices.length})
          </div>
        </div>

        <button
          type="button"
          onClick={() => onExportExcel('outward')}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '5px',
            padding: '6px 12px',
            fontSize: '0.78rem',
            fontWeight: 700,
            color: '#7c3aed',
            background: '#f5f3ff',
            border: '1px solid #ddd6fe',
            borderRadius: '6px',
            cursor: 'pointer'
          }}
        >
          <FileSpreadsheet size={13} /> Download Sales GST (Excel)
        </button>
      </div>

      <div style={{ overflowX: 'auto', WebkitOverflowScrolling: 'touch', maxWidth: '100%' }}>
        <table style={{ width: '100%', minWidth: '950px', borderCollapse: 'collapse', fontSize: '0.8rem' }}>
          <thead>
            <tr style={{ background: 'var(--bg-th, #f8fafc)', borderBottom: '2px solid var(--border-color, #e2e8f0)', color: 'var(--text-secondary, #475569)' }}>
              <th style={{ textAlign: 'left', padding: '9px 10px', fontWeight: 800 }}>Bill #</th>
              <th style={{ textAlign: 'left', padding: '9px 10px', fontWeight: 800 }}>Date</th>
              <th style={{ textAlign: 'left', padding: '9px 10px', fontWeight: 800 }}>Customer Name</th>
              <th style={{ textAlign: 'left', padding: '9px 10px', fontWeight: 800 }}>GST Number</th>
              <th style={{ textAlign: 'right', padding: '9px 10px', fontWeight: 800 }}>Bill Amount (Without Tax) (₹)</th>
              <th style={{ textAlign: 'center', padding: '9px 10px', fontWeight: 800 }}>GST %</th>
              <th style={{ textAlign: 'right', padding: '9px 10px', fontWeight: 800, color: '#7c3aed' }}>CGST (₹)</th>
              <th style={{ textAlign: 'right', padding: '9px 10px', fontWeight: 800, color: '#7c3aed' }}>SGST (₹)</th>
              <th style={{ textAlign: 'right', padding: '9px 10px', fontWeight: 800, color: '#7c3aed' }}>IGST (₹)</th>
              <th style={{ textAlign: 'right', padding: '9px 10px', fontWeight: 800, color: '#6d28d9' }}>Total GST (₹)</th>
              <th style={{ textAlign: 'right', padding: '9px 10px', fontWeight: 800, color: '#2563eb' }}>TDS Cut (₹)</th>
              <th style={{ textAlign: 'right', padding: '9px 10px', fontWeight: 800 }}>Total Bill Amount (₹)</th>
              <th style={{ textAlign: 'center', padding: '9px 10px', fontWeight: 800 }}>View</th>
            </tr>
          </thead>
          <tbody>
            {filteredInvoices.length === 0 ? (
              <tr>
                <td colSpan={13} style={{ textAlign: 'center', padding: '2.5rem', color: '#94a3b8' }}>
                  No sales bills found for this period.
                </td>
              </tr>
            ) : (
              visibleRows.map((inv) => (
                <tr
                  key={inv.id}
                  style={{ borderBottom: '1px solid var(--border-light, #f1f5f9)', transition: 'background 0.15s ease' }}
                  onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--bg-hover, #f8fafc)')}
                  onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
                >
                  <td style={{ padding: '8px 10px', fontWeight: 800, color: '#4f46e5' }}>{inv.invoiceNo}</td>
                  <td style={{ padding: '8px 10px', color: 'var(--text-muted, #64748b)' }}>{inv.dateFormatted}</td>
                  <td style={{ padding: '8px 10px', fontWeight: 700, color: 'var(--text-primary, #1e293b)' }}>
                    {inv.partyName}
                    <div style={{ fontSize: '0.7rem', color: 'var(--text-muted, #94a3b8)' }}>{inv.state}</div>
                  </td>
                  <td style={{ padding: '8px 10px', fontFamily: 'monospace', fontSize: '0.74rem' }}>
                    {inv.gstin ? (
                      <span style={{ color: 'var(--text-primary, #0f172a)', fontWeight: 600 }}>{inv.gstin}</span>
                    ) : (
                      <span style={{ color: 'var(--text-muted, #94a3b8)', fontStyle: 'italic' }}>Unregistered (B2C)</span>
                    )}
                  </td>
                  <td style={{ padding: '8px 10px', textAlign: 'right', fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>{fmtNum(inv.taxable)}</td>
                  <td style={{ padding: '8px 10px', textAlign: 'center' }}>
                    <span style={{ fontSize: '0.72rem', padding: '2px 6px', background: '#eef2ff', color: '#4f46e5', borderRadius: '4px', fontWeight: 700 }}>
                      {inv.gstRate}%
                    </span>
                  </td>
                  <td style={{ padding: '8px 10px', textAlign: 'right', color: '#7c3aed', fontVariantNumeric: 'tabular-nums' }}>{inv.cgst > 0 ? fmtNum(inv.cgst) : '-'}</td>
                  <td style={{ padding: '8px 10px', textAlign: 'right', color: '#7c3aed', fontVariantNumeric: 'tabular-nums' }}>{inv.sgst > 0 ? fmtNum(inv.sgst) : '-'}</td>
                  <td style={{ padding: '8px 10px', textAlign: 'right', color: '#7c3aed', fontVariantNumeric: 'tabular-nums' }}>{inv.igst > 0 ? fmtNum(inv.igst) : '-'}</td>
                  <td style={{ padding: '8px 10px', textAlign: 'right', fontWeight: 800, color: '#6d28d9', fontVariantNumeric: 'tabular-nums' }}>{fmtNum(inv.totalTax)}</td>
                  <td style={{ padding: '8px 10px', textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                    {inv.tdsAmount > 0 ? (
                      <div>
                        <span style={{ color: '#2563eb', fontWeight: 800 }}>- {fmtNum(inv.tdsAmount)}</span>
                        <div style={{ fontSize: '0.68rem', color: '#64748b' }}>{inv.tdsSection} @ {inv.tdsRate}%</div>
                      </div>
                    ) : (
                      <span style={{ color: '#94a3b8' }}>-</span>
                    )}
                  </td>
                  <td style={{ padding: '8px 10px', textAlign: 'right', fontWeight: 800, color: 'var(--text-primary, #0f172a)', fontVariantNumeric: 'tabular-nums' }}>{fmtNum(inv.grandTotal)}</td>
                  <td style={{ padding: '8px 10px', textAlign: 'center' }}>
                    {onViewInvoice && (
                      <button
                        type="button"
                        onClick={() => onViewInvoice(inv._raw)}
                        style={{
                          padding: '4px 8px',
                          fontSize: '0.72rem',
                          fontWeight: 700,
                          color: '#4f46e5',
                          background: '#f5f3ff',
                          border: '1px solid #ddd6fe',
                          borderRadius: '6px',
                          cursor: 'pointer'
                        }}
                        title="View Full Invoice Details"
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

      <GstPaginationBar page={page} pageSize={pageSize} totalCount={filteredInvoices.length} onPageChange={onPageChange} />
    </div>
  );
}
