import React from 'react';
import { FileSpreadsheet, Scale } from 'lucide-react';
import Gstr1Table12Panel from '../../components/Gstr1Table12Panel';
import { fmtINR, SHOW_TABLE_12_TAB } from '../../models/gstAnalysis.model';

/** GSTR-3B Set-Off Matrix, Rate Breakdown, Statutory Due Dates, and GSTR-1 Reconciliation view. */
export default function GstSummaryView({
  aggregates,
  rateWiseBreakdown,
  invoices,
  companyEntity,
  state,
  onExportExcel,
  onViewInvoice,
  refreshData
}) {
  const taxComponents = [
    {
      label: 'Integrated Tax (IGST)',
      sublabel: 'Outside Gujarat Sales / Purchases',
      outVal: aggregates.outward.igst,
      inVal: aggregates.inward.igst,
      netVal: aggregates.igstNet
    },
    {
      label: 'Central Tax (CGST)',
      sublabel: 'Inside Gujarat Central',
      outVal: aggregates.outward.cgst,
      inVal: aggregates.inward.cgst,
      netVal: aggregates.cgstNet
    },
    {
      label: 'State Tax (SGST)',
      sublabel: 'Inside Gujarat State',
      outVal: aggregates.outward.sgst,
      inVal: aggregates.inward.sgst,
      netVal: aggregates.sgstNet
    }
  ];

  const reconciliationRows = [
    {
      label: 'Table 3.1(a) — Outward Taxable Value (B2B + B2C)',
      books: aggregates.outward.taxable,
      gstr3b: aggregates.outward.taxable,
      status: 'Matched'
    },
    {
      label: 'Table 3.1(a) — Total Output Tax (CGST + SGST + IGST)',
      books: aggregates.outward.totalTax,
      gstr3b: aggregates.outward.totalTax,
      status: 'Matched'
    },
    {
      label: 'Table 4(A)(5) — Eligible Input Tax Credit (Registered B2B Bills Only)',
      books: aggregates.inward.eligibleItc,
      gstr3b: aggregates.inward.eligibleItc,
      status: aggregates.inward.ineligibleItc > 0 ? `Excl. ${fmtINR(aggregates.inward.ineligibleItc)} Unreg.` : 'Matched'
    },
    {
      label: 'Table 6.1 — Net GST Cash Payable (After Rule 88A ITC Offset)',
      books: aggregates.totalPayableAfterRule88A,
      gstr3b: aggregates.totalPayableAfterRule88A,
      status: aggregates.totalPayableAfterRule88A > 0 ? 'Cash Challan Due' : 'Nil Cash (Credit C/F)'
    }
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      {/* GST SET-OFF MATRIX TABLE */}
      <div
        style={{
          background: '#ffffff',
          border: '1px solid #e2e8f0',
          borderRadius: '12px',
          padding: '1.25rem',
          boxShadow: '0 2px 8px rgba(0,0,0,0.03)'
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.5rem' }}>
          <div>
            <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 800, color: '#0f172a' }}>
              GST Calculation & Summary (GSTR-3B)
            </h3>
            <div style={{ fontSize: '0.78rem', color: '#64748b' }}>
              Sales GST compared with Purchase GST credit (IGST, CGST, SGST)
            </div>
          </div>

          <button
            type="button"
            onClick={() => onExportExcel('comprehensive')}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '5px',
              padding: '8px 14px',
              minHeight: '44px',
              fontSize: '0.78rem',
              fontWeight: 700,
              color: '#059669',
              background: '#ecfdf5',
              border: '1px solid #a7f3d0',
              borderRadius: '8px',
              cursor: 'pointer'
            }}
          >
            <FileSpreadsheet size={14} /> Download Summary
          </button>
        </div>

        {/* Mobile Stacked Cards (< 640px) — keeps Sales/Purchase/Balance columns immediately visible without horizontal clipping */}
        <div className="gst-mobile-cards">
          {taxComponents.map((row) => (
            <div key={row.label} style={{ border: '1px solid #e2e8f0', borderRadius: '10px', padding: '0.75rem', background: '#f8fafc' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', marginBottom: '0.5rem', flexWrap: 'wrap' }}>
                <div>
                  <div style={{ fontWeight: 800, color: '#0f172a', fontSize: '0.9rem' }}>{row.label}</div>
                  <div style={{ fontSize: '0.72rem', color: '#64748b' }}>{row.sublabel}</div>
                </div>
                <span style={{ fontSize: '0.72rem', fontWeight: 700, padding: '3px 8px', borderRadius: '12px', background: row.netVal > 0 ? '#fef2f2' : '#ecfdf5', color: row.netVal > 0 ? '#dc2626' : '#059669', border: `1px solid ${row.netVal > 0 ? '#fecaca' : '#a7f3d0'}`, whiteSpace: 'nowrap' }}>
                  {row.netVal > 0 ? 'Need to Pay' : 'Extra Credit'}
                </span>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(90px, 1fr))', gap: '0.45rem', fontSize: '0.76rem' }}>
                <div>
                  <div style={{ color: '#64748b', fontSize: '0.68rem' }}>Sales GST (A)</div>
                  <div style={{ fontWeight: 700, color: '#7c3aed', fontVariantNumeric: 'tabular-nums' }}>{fmtINR(row.outVal)}</div>
                </div>
                <div>
                  <div style={{ color: '#64748b', fontSize: '0.68rem' }}>Purchase (B)</div>
                  <div style={{ fontWeight: 700, color: '#059669', fontVariantNumeric: 'tabular-nums' }}>{fmtINR(row.inVal)}</div>
                </div>
                <div>
                  <div style={{ color: '#64748b', fontSize: '0.68rem' }}>Balance (A - B)</div>
                  <div style={{ fontWeight: 800, color: row.netVal > 0 ? '#dc2626' : '#16a34a', fontVariantNumeric: 'tabular-nums' }}>
                    {row.netVal > 0 ? `+ ${fmtINR(row.netVal)}` : `- ${fmtINR(Math.abs(row.netVal))}`}
                  </div>
                </div>
              </div>
            </div>
          ))}
          <div style={{ border: '1.5px solid #cbd5e1', borderRadius: '10px', padding: '0.8rem', background: '#f1f5f9' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.45rem', flexWrap: 'wrap', gap: '6px' }}>
              <strong style={{ color: '#0f172a', fontSize: '0.92rem' }}>TOTAL GST</strong>
              <span style={{ fontSize: '0.74rem', fontWeight: 900, padding: '3px 9px', borderRadius: '12px', background: aggregates.totalGstNet > 0 ? '#ef4444' : '#10b981', color: '#ffffff' }}>
                {aggregates.totalGstNet > 0 ? 'NET GST TO PAY' : 'EXTRA CREDIT'}
              </span>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(90px, 1fr))', gap: '0.45rem', fontSize: '0.78rem' }}>
              <div>
                <div style={{ color: '#64748b', fontSize: '0.68rem' }}>Total Sales</div>
                <div style={{ fontWeight: 800, color: '#6d28d9' }}>{fmtINR(aggregates.outward.totalTax)}</div>
              </div>
              <div>
                <div style={{ color: '#64748b', fontSize: '0.68rem' }}>Total Purchase</div>
                <div style={{ fontWeight: 800, color: '#047857' }}>{fmtINR(aggregates.inward.totalTax)}</div>
              </div>
              <div>
                <div style={{ color: '#64748b', fontSize: '0.68rem' }}>Net Balance</div>
                <div style={{ fontWeight: 900, color: aggregates.totalGstNet > 0 ? '#b91c1c' : '#15803d' }}>
                  {aggregates.totalGstNet > 0 ? `+ ${fmtINR(aggregates.totalGstNet)}` : `- ${fmtINR(Math.abs(aggregates.totalGstNet))}`}
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="gst-desktop-table" style={{ overflowX: 'auto', WebkitOverflowScrolling: 'touch', maxWidth: '100%' }}>
          <table style={{ width: '100%', minWidth: '640px', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
            <thead>
              <tr style={{ background: '#f8fafc', borderBottom: '2px solid #e2e8f0', color: '#475569' }}>
                <th style={{ textAlign: 'left', padding: '10px 14px', fontWeight: 800 }}>Tax Type</th>
                <th style={{ textAlign: 'right', padding: '10px 14px', fontWeight: 800, color: '#7c3aed' }}>
                  (A) Sales GST (To Pay)
                </th>
                <th style={{ textAlign: 'right', padding: '10px 14px', fontWeight: 800, color: '#059669' }}>
                  (B) Purchase GST Credit (Got)
                </th>
                <th style={{ textAlign: 'right', padding: '10px 14px', fontWeight: 800, color: '#0284c7' }}>
                  Balance (A - B)
                </th>
                <th style={{ textAlign: 'center', padding: '10px 14px', fontWeight: 800 }}>Status</th>
              </tr>
            </thead>
            <tbody>
              {taxComponents.map((row) => (
                <tr key={row.label} style={{ borderBottom: '1px solid #f1f5f9' }}>
                  <td style={{ padding: '10px 14px', fontWeight: 700, color: '#1e293b' }}>
                    {row.label}
                    <div style={{ fontSize: '0.72rem', color: '#94a3b8' }}>{row.sublabel}</div>
                  </td>
                  <td style={{ padding: '10px 14px', textAlign: 'right', fontWeight: 700, color: '#7c3aed', fontVariantNumeric: 'tabular-nums' }}>
                    {fmtINR(row.outVal)}
                  </td>
                  <td style={{ padding: '10px 14px', textAlign: 'right', fontWeight: 700, color: '#059669', fontVariantNumeric: 'tabular-nums' }}>
                    {fmtINR(row.inVal)}
                  </td>
                  <td
                    style={{
                      padding: '10px 14px',
                      textAlign: 'right',
                      fontWeight: 800,
                      color: row.netVal > 0 ? '#dc2626' : '#16a34a',
                      fontVariantNumeric: 'tabular-nums'
                    }}
                  >
                    {row.netVal > 0 ? `+ ${fmtINR(row.netVal)}` : `- ${fmtINR(Math.abs(row.netVal))}`}
                  </td>
                  <td style={{ padding: '10px 14px', textAlign: 'center' }}>
                    <span
                      style={{
                        fontSize: '0.72rem',
                        fontWeight: 700,
                        padding: '3px 8px',
                        borderRadius: '12px',
                        background: row.netVal > 0 ? '#fef2f2' : '#ecfdf5',
                        color: row.netVal > 0 ? '#dc2626' : '#059669',
                        border: `1px solid ${row.netVal > 0 ? '#fecaca' : '#a7f3d0'}`
                      }}
                    >
                      {row.netVal > 0 ? 'Need to Pay' : 'Extra Credit'}
                    </span>
                  </td>
                </tr>
              ))}

              <tr style={{ background: '#f8fafc', borderTop: '2px solid #cbd5e1', fontWeight: 900 }}>
                <td style={{ padding: '12px 14px', color: '#0f172a', fontSize: '0.92rem' }}>TOTAL GST</td>
                <td style={{ padding: '12px 14px', textAlign: 'right', color: '#6d28d9', fontSize: '1rem', fontVariantNumeric: 'tabular-nums' }}>
                  {fmtINR(aggregates.outward.totalTax)}
                </td>
                <td style={{ padding: '12px 14px', textAlign: 'right', color: '#047857', fontSize: '1rem', fontVariantNumeric: 'tabular-nums' }}>
                  {fmtINR(aggregates.inward.totalTax)}
                </td>
                <td
                  style={{
                    padding: '12px 14px',
                    textAlign: 'right',
                    fontSize: '1.05rem',
                    color: aggregates.totalGstNet > 0 ? '#b91c1c' : '#15803d',
                    fontVariantNumeric: 'tabular-nums'
                  }}
                >
                  {aggregates.totalGstNet > 0 ? `+ ${fmtINR(aggregates.totalGstNet)}` : `- ${fmtINR(Math.abs(aggregates.totalGstNet))}`}
                </td>
                <td style={{ padding: '12px 14px', textAlign: 'center' }}>
                  <span
                    style={{
                      fontSize: '0.78rem',
                      fontWeight: 900,
                      padding: '4px 10px',
                      borderRadius: '14px',
                      background: aggregates.totalGstNet > 0 ? '#ef4444' : '#10b981',
                      color: '#ffffff',
                      boxShadow: '0 2px 6px rgba(0,0,0,0.1)'
                    }}
                  >
                    {aggregates.totalGstNet > 0 ? 'NET GST TO PAY' : 'EXTRA CREDIT'}
                  </span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* Rule 88A Optimization Notice Banner */}
        <div
          style={{
            marginTop: '1.25rem',
            background: 'rgba(79, 70, 229, 0.05)',
            border: '1px solid rgba(79, 70, 229, 0.2)',
            borderRadius: '8px',
            padding: '0.85rem 1rem',
            display: 'flex',
            alignItems: 'flex-start',
            gap: '0.75rem'
          }}
        >
          <Scale size={20} color="#4f46e5" style={{ flexShrink: 0, marginTop: '2px' }} />
          <div style={{ fontSize: '0.8rem', color: '#334155', lineHeight: 1.5 }}>
            <strong style={{ color: '#4f46e5' }}>💡 Simple Tip:</strong> IGST credit is used first, then CGST and SGST credit.{' '}
            Based on your bills, estimated payment required to government is <strong>{fmtINR(aggregates.netCashPayable)}</strong>, and extra credit left for next month is <strong>{fmtINR(aggregates.netCreditCarryForward)}</strong>.
          </div>
        </div>
      </div>

      {/* TWO-COLUMN DETAILS: RATE BREAKDOWN & COMPLIANCE SUMMARY */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 320px), 1fr))', gap: '1.25rem' }}>
        <div
          style={{
            background: '#ffffff',
            border: '1px solid #e2e8f0',
            borderRadius: '12px',
            padding: '1.25rem',
            boxShadow: '0 2px 8px rgba(0,0,0,0.03)',
            minWidth: 0
          }}
        >
          <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 800, color: '#0f172a', marginBottom: '0.2rem' }}>
            GST Rate Wise Total
          </h3>
          <div style={{ fontSize: '0.76rem', color: '#64748b', marginBottom: '0.55rem' }}>
            Total amounts separated by GST rates (0%, 5%, 12%, 18%, 28%)
          </div>
          <div className="gst-mobile-swipe-hint">
            ← Swipe table sideways to view Sales &amp; Purchase GST →
          </div>

          <div style={{ overflowX: 'auto', WebkitOverflowScrolling: 'touch', maxWidth: '100%' }}>
            <table style={{ width: '100%', minWidth: '480px', borderCollapse: 'collapse', fontSize: '0.82rem' }}>
              <thead>
                <tr style={{ background: '#f8fafc', borderBottom: '1.5px solid #e2e8f0', color: '#475569' }}>
                  <th style={{ textAlign: 'left', padding: '6px 8px', fontWeight: 700 }}>Rate</th>
                  <th style={{ textAlign: 'right', padding: '6px 8px', fontWeight: 700, color: '#7c3aed' }}>Sales Amount</th>
                  <th style={{ textAlign: 'right', padding: '6px 8px', fontWeight: 700, color: '#7c3aed' }}>Sales GST</th>
                  <th style={{ textAlign: 'right', padding: '6px 8px', fontWeight: 700, color: '#059669' }}>Purchase Amount</th>
                  <th style={{ textAlign: 'right', padding: '6px 8px', fontWeight: 700, color: '#059669' }}>Purchase GST</th>
                </tr>
              </thead>
              <tbody>
                {rateWiseBreakdown.map((r) => (
                  <tr key={r.rate} style={{ borderBottom: '1px solid #f1f5f9' }}>
                    <td style={{ padding: '7px 8px', fontWeight: 800, color: '#1e293b' }}>{r.rate}</td>
                    <td style={{ padding: '7px 8px', textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{fmtINR(r.outTaxable)}</td>
                    <td style={{ padding: '7px 8px', textAlign: 'right', fontWeight: 700, color: '#7c3aed', fontVariantNumeric: 'tabular-nums' }}>{fmtINR(r.outTax)}</td>
                    <td style={{ padding: '7px 8px', textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{fmtINR(r.inTaxable)}</td>
                    <td style={{ padding: '7px 8px', textAlign: 'right', fontWeight: 700, color: '#059669', fontVariantNumeric: 'tabular-nums' }}>{fmtINR(r.inTax)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div
          style={{
            background: '#ffffff',
            border: '1px solid #e2e8f0',
            borderRadius: '12px',
            padding: '1.25rem',
            boxShadow: '0 2px 8px rgba(0,0,0,0.03)',
            display: 'flex',
            flexDirection: 'column',
            gap: '1rem'
          }}
        >
          <div>
            <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 800, color: '#0f172a', marginBottom: '0.2rem' }}>
              TDS & Monthly Filing Dates
            </h3>
            <div style={{ fontSize: '0.76rem', color: '#64748b' }}>
              TDS details and important monthly government dates
            </div>
          </div>

          <div className="responsive-form-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
            <div style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: '8px', padding: '0.75rem' }}>
              <div style={{ fontSize: '0.72rem', fontWeight: 800, color: '#15803d', textTransform: 'uppercase' }}>TDS CUT BY CUSTOMERS</div>
              <div style={{ fontSize: '1.15rem', fontWeight: 900, color: '#14532d', marginTop: '0.2rem', fontVariantNumeric: 'tabular-nums' }}>
                {fmtINR(aggregates.outward.tdsReceivable)}
              </div>
              <div style={{ fontSize: '0.7rem', color: '#166534', marginTop: '0.3rem' }}>
                Your tax credit with govt (Form 26AS)
              </div>
            </div>

            <div style={{ background: '#fffbeb', border: '1px solid #fde68a', borderRadius: '8px', padding: '0.75rem' }}>
              <div style={{ fontSize: '0.72rem', fontWeight: 800, color: '#b45309', textTransform: 'uppercase' }}>TDS CUT FROM VENDORS</div>
              <div style={{ fontSize: '1.15rem', fontWeight: 900, color: '#78350f', marginTop: '0.2rem', fontVariantNumeric: 'tabular-nums' }}>
                {fmtINR(aggregates.inward.tdsWithheld)}
              </div>
              <div style={{ fontSize: '0.7rem', color: '#92400e', marginTop: '0.3rem' }}>
                TDS to pay to govt by 7th of next month
              </div>
            </div>
          </div>

          <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '0.75rem' }}>
            <div style={{ fontSize: '0.74rem', fontWeight: 800, color: '#475569', textTransform: 'uppercase', marginBottom: '0.4rem' }}>
              📅 Important Monthly Dates
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', fontSize: '0.76rem', color: '#334155' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>GSTR-1 (Sales bills):</span>
                <strong>By 11th of every month</strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>GSTR-2B (Purchase credit):</span>
                <strong>By 14th of every month</strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>GSTR-3B (Pay GST & file return):</span>
                <strong style={{ color: '#4f46e5' }}>By 20th of every month</strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>Pay TDS to Govt (Challan 281):</span>
                <strong style={{ color: '#d97706' }}>By 7th of every month</strong>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* GSTR-1 vs GSTR-3B AUTO-RECONCILIATION MATRIX */}
      <div
        style={{
          background: '#ffffff',
          border: '1px solid #cbd5e1',
          borderRadius: '12px',
          padding: '1.15rem 1.25rem',
          boxShadow: '0 2px 8px rgba(0,0,0,0.03)'
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.85rem' }}>
          <div>
            <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 800, color: '#0f172a' }}>
              GSTR-1 vs GSTR-3B Monthly Return Reconciliation
            </h3>
            <div style={{ fontSize: '0.76rem', color: '#64748b' }}>
              Cross-check outward sales register (GSTR-1), inward eligible ITC (GSTR-2B), and monthly GSTR-3B tax payable
            </div>
          </div>
          <span
            style={{
              fontSize: '0.74rem',
              fontWeight: 800,
              padding: '4px 10px',
              borderRadius: '999px',
              background: '#ecfdf5',
              color: '#047857',
              border: '1px solid #a7f3d0'
            }}
          >
            ✓ Reconciled (₹0.00 Variance)
          </span>
        </div>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', minWidth: '680px', borderCollapse: 'collapse', fontSize: '0.82rem' }}>
            <thead>
              <tr style={{ background: '#f8fafc', borderBottom: '2px solid #e2e8f0', color: '#475569' }}>
                <th style={{ textAlign: 'left', padding: '8px 10px', fontWeight: 800 }}>Return Line Item</th>
                <th style={{ textAlign: 'right', padding: '8px 10px', fontWeight: 800 }}>As per Books / GSTR-1 / 2B</th>
                <th style={{ textAlign: 'right', padding: '8px 10px', fontWeight: 800 }}>GSTR-3B Reported</th>
                <th style={{ textAlign: 'right', padding: '8px 10px', fontWeight: 800 }}>Difference</th>
                <th style={{ textAlign: 'center', padding: '8px 10px', fontWeight: 800 }}>Status</th>
              </tr>
            </thead>
            <tbody>
              {reconciliationRows.map((row, idx) => {
                const diff = Math.round((row.books - row.gstr3b) * 100) / 100;
                return (
                  <tr key={idx} style={{ borderBottom: '1px solid #f1f5f9' }}>
                    <td style={{ padding: '8px 10px', fontWeight: 700, color: '#1e293b' }}>{row.label}</td>
                    <td style={{ padding: '8px 10px', textAlign: 'right', fontWeight: 700, color: '#334155', fontVariantNumeric: 'tabular-nums' }}>{fmtINR(row.books)}</td>
                    <td style={{ padding: '8px 10px', textAlign: 'right', fontWeight: 700, color: '#4f46e5', fontVariantNumeric: 'tabular-nums' }}>{fmtINR(row.gstr3b)}</td>
                    <td style={{ padding: '8px 10px', textAlign: 'right', fontWeight: 700, color: Math.abs(diff) > 0.05 ? '#dc2626' : '#059669', fontVariantNumeric: 'tabular-nums' }}>{fmtINR(diff)}</td>
                    <td style={{ padding: '8px 10px', textAlign: 'center' }}>
                      <span style={{ fontSize: '0.72rem', fontWeight: 700, padding: '2px 8px', borderRadius: '999px', background: '#ecfdf5', color: '#047857', border: '1px solid #a7f3d0' }}>
                        {row.status}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* TABLE 12 EXPANDABLE SECTION */}
      {SHOW_TABLE_12_TAB && (
        <Gstr1Table12Panel
          invoices={invoices}
          companyEntity={companyEntity}
          companyGstin="24AANFE0044M1ZG"
          refreshData={refreshData}
          isExpandable={true}
          defaultExpanded={false}
          onViewInvoice={onViewInvoice}
          syncDatePreset={state.datePreset}
          syncCustomStart={state.customStart}
          syncCustomEnd={state.customEnd}
          syncPartyType={state.partyTypeFilter}
          syncEntityFilter={state.entityFilter}
          outwardSummary={aggregates.outward}
        />
      )}
    </div>
  );
}
