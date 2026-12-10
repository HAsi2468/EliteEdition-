import React from 'react';
import { ArrowUpRight, ArrowDownLeft, Scale, ShieldCheck } from 'lucide-react';
import { fmtINR } from '../../models/gstAnalysis.model';

/** Horizontally scrollable 4 executive KPI cards for Outward GST, Inward ITC, Net GSTR-3B, and TDS. */
export default function GstKpiCardsTrack({ aggregates, outwardCount, inwardCount }) {
  return (
    <div className="glass-scroll-track">
      {/* Card 1: Outward GST Liability */}
      <div
        style={{
          background: 'linear-gradient(135deg, #ffffff 0%, #f5f3ff 100%)',
          border: '1.5px solid #ddd6fe',
          borderRadius: '14px',
          padding: '1.15rem 1.25rem',
          boxShadow: '0 4px 14px rgba(124, 58, 237, 0.06)',
          position: 'relative',
          overflow: 'hidden'
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <div>
            <div style={{ fontSize: '0.74rem', fontWeight: 800, color: '#7c3aed', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              SALES GST (TAX ON SALES)
            </div>
            <div style={{ fontSize: '1.45rem', fontWeight: 900, color: '#4c1d95', marginTop: '0.2rem', fontVariantNumeric: 'tabular-nums' }}>
              {fmtINR(aggregates.outward.totalTax)}
            </div>
          </div>
          <div style={{ width: '36px', height: '36px', borderRadius: '8px', background: '#ede9fe', color: '#7c3aed', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <ArrowUpRight size={20} />
          </div>
        </div>

        <div style={{ fontSize: '0.78rem', color: '#6d28d9', marginTop: '0.5rem', fontWeight: 600 }}>
          Sales Amount (Without Tax): <strong>{fmtINR(aggregates.outward.taxable)}</strong>
        </div>

        <div style={{ display: 'flex', gap: '0.35rem', marginTop: '0.65rem', flexWrap: 'wrap' }}>
          <span style={{ fontSize: '0.7rem', padding: '2px 6px', background: '#ffffff', borderRadius: '4px', border: '1px solid #ddd6fe', color: '#5b21b6', fontWeight: 700 }}>
            CGST: {fmtINR(aggregates.outward.cgst)}
          </span>
          <span style={{ fontSize: '0.7rem', padding: '2px 6px', background: '#ffffff', borderRadius: '4px', border: '1px solid #ddd6fe', color: '#5b21b6', fontWeight: 700 }}>
            SGST: {fmtINR(aggregates.outward.sgst)}
          </span>
          <span style={{ fontSize: '0.7rem', padding: '2px 6px', background: '#ffffff', borderRadius: '4px', border: '1px solid #ddd6fe', color: '#5b21b6', fontWeight: 700 }}>
            IGST: {fmtINR(aggregates.outward.igst)}
          </span>
        </div>

        <div style={{ fontSize: '0.72rem', color: '#7c3aed', opacity: 0.85, marginTop: '0.5rem' }}>
          From {outwardCount} sales bills ({aggregates.outward.b2bCount} with GST, {aggregates.outward.b2cCount} without GST)
        </div>
      </div>

      {/* Card 2: Inward Input Tax Credit (ITC) */}
      <div
        style={{
          background: 'linear-gradient(135deg, #ffffff 0%, #ecfdf5 100%)',
          border: '1.5px solid #a7f3d0',
          borderRadius: '14px',
          padding: '1.15rem 1.25rem',
          boxShadow: '0 4px 14px rgba(16, 185, 129, 0.06)',
          position: 'relative',
          overflow: 'hidden'
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <div>
            <div style={{ fontSize: '0.74rem', fontWeight: 800, color: '#059669', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              PURCHASE GST CREDIT (ITC)
            </div>
            <div style={{ fontSize: '1.45rem', fontWeight: 900, color: '#064e3b', marginTop: '0.2rem', fontVariantNumeric: 'tabular-nums' }}>
              {fmtINR(aggregates.inward.totalTax)}
            </div>
          </div>
          <div style={{ width: '36px', height: '36px', borderRadius: '8px', background: '#d1fae5', color: '#059669', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <ArrowDownLeft size={20} />
          </div>
        </div>

        <div style={{ fontSize: '0.78rem', color: '#047857', marginTop: '0.5rem', fontWeight: 600 }}>
          Purchase Amount (Without Tax): <strong>{fmtINR(aggregates.inward.taxable)}</strong>
        </div>

        <div style={{ display: 'flex', gap: '0.35rem', marginTop: '0.65rem', flexWrap: 'wrap' }}>
          <span style={{ fontSize: '0.7rem', padding: '2px 6px', background: '#ffffff', borderRadius: '4px', border: '1px solid #a7f3d0', color: '#065f46', fontWeight: 700 }}>
            Input CGST: {fmtINR(aggregates.inward.cgst)}
          </span>
          <span style={{ fontSize: '0.7rem', padding: '2px 6px', background: '#ffffff', borderRadius: '4px', border: '1px solid #a7f3d0', color: '#065f46', fontWeight: 700 }}>
            Input SGST: {fmtINR(aggregates.inward.sgst)}
          </span>
          <span style={{ fontSize: '0.7rem', padding: '2px 6px', background: '#ffffff', borderRadius: '4px', border: '1px solid #a7f3d0', color: '#065f46', fontWeight: 700 }}>
            Input IGST: {fmtINR(aggregates.inward.igst)}
          </span>
        </div>

        <div style={{ fontSize: '0.72rem', color: '#059669', opacity: 0.85, marginTop: '0.5rem' }}>
          From {inwardCount} purchase bills
        </div>
      </div>

      {/* Card 3: Net GST Settlement Position (GSTR-3B) */}
      <div
        style={{
          background: aggregates.totalGstNet > 0
            ? 'linear-gradient(135deg, #ffffff 0%, #fff1f2 100%)'
            : 'linear-gradient(135deg, #ffffff 0%, #f0fdf4 100%)',
          border: `1.5px solid ${aggregates.totalGstNet > 0 ? '#fecdd3' : '#bbf7d0'}`,
          borderRadius: '14px',
          padding: '1.15rem 1.25rem',
          boxShadow: '0 4px 14px rgba(0,0,0,0.05)',
          position: 'relative',
          overflow: 'hidden'
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <div>
            <div
              style={{
                fontSize: '0.74rem',
                fontWeight: 800,
                color: aggregates.totalGstNet > 0 ? '#e11d48' : '#15803d',
                textTransform: 'uppercase',
                letterSpacing: '0.04em'
              }}
            >
              {aggregates.totalGstNet > 0 ? 'GST TO PAY TO GOVT' : 'EXTRA GST CREDIT (SAVED)'}
            </div>
            <div
              style={{
                fontSize: '1.45rem',
                fontWeight: 900,
                color: aggregates.totalGstNet > 0 ? '#9f1239' : '#14532d',
                marginTop: '0.2rem',
                fontVariantNumeric: 'tabular-nums'
              }}
            >
              {fmtINR(Math.abs(aggregates.totalGstNet))}
            </div>
          </div>
          <div
            style={{
              width: '36px',
              height: '36px',
              borderRadius: '8px',
              background: aggregates.totalGstNet > 0 ? '#ffe4e6' : '#dcfce7',
              color: aggregates.totalGstNet > 0 ? '#e11d48' : '#15803d',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}
          >
            <Scale size={20} />
          </div>
        </div>

        <div style={{ fontSize: '0.78rem', color: aggregates.totalGstNet > 0 ? '#be123c' : '#166534', marginTop: '0.5rem', fontWeight: 600 }}>
          {aggregates.totalGstNet > 0 ? (
            <span>⚠️ Sales GST is more than Purchase GST credit. You need to pay the remaining GST.</span>
          ) : (
            <span>✅ Purchase GST credit covers your Sales GST. Extra credit will be used next month.</span>
          )}
        </div>

        <div style={{ display: 'flex', gap: '0.35rem', marginTop: '0.65rem', flexWrap: 'wrap' }}>
          <span style={{ fontSize: '0.7rem', padding: '2px 6px', background: '#ffffff', borderRadius: '4px', border: '1px solid #cbd5e1', color: aggregates.cgstNet > 0 ? '#b91c1c' : '#15803d', fontWeight: 700 }}>
            CGST: {aggregates.cgstNet > 0 ? `Pay ${fmtINR(aggregates.cgstNet)}` : `Credit ${fmtINR(Math.abs(aggregates.cgstNet))}`}
          </span>
          <span style={{ fontSize: '0.7rem', padding: '2px 6px', background: '#ffffff', borderRadius: '4px', border: '1px solid #cbd5e1', color: aggregates.sgstNet > 0 ? '#b91c1c' : '#15803d', fontWeight: 700 }}>
            SGST: {aggregates.sgstNet > 0 ? `Pay ${fmtINR(aggregates.sgstNet)}` : `Credit ${fmtINR(Math.abs(aggregates.sgstNet))}`}
          </span>
          <span style={{ fontSize: '0.7rem', padding: '2px 6px', background: '#ffffff', borderRadius: '4px', border: '1px solid #cbd5e1', color: aggregates.igstNet > 0 ? '#b91c1c' : '#15803d', fontWeight: 700 }}>
            IGST: {aggregates.igstNet > 0 ? `Pay ${fmtINR(aggregates.igstNet)}` : `Credit ${fmtINR(Math.abs(aggregates.igstNet))}`}
          </span>
        </div>

        <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: '0.5rem' }}>
          Monthly calculation for GSTR-3B
        </div>
      </div>

      {/* Card 4: TDS Summary */}
      <div
        style={{
          background: 'linear-gradient(135deg, #ffffff 0%, #eff6ff 100%)',
          border: '1.5px solid #bfdbfe',
          borderRadius: '14px',
          padding: '1.15rem 1.25rem',
          boxShadow: '0 4px 14px rgba(37, 99, 235, 0.06)',
          position: 'relative',
          overflow: 'hidden'
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <div>
            <div style={{ fontSize: '0.74rem', fontWeight: 800, color: '#2563eb', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              TDS SUMMARY (TAX CUT)
            </div>
            <div style={{ fontSize: '1.45rem', fontWeight: 900, color: '#1e40af', marginTop: '0.2rem', fontVariantNumeric: 'tabular-nums' }}>
              {fmtINR(aggregates.outward.tdsReceivable)}
            </div>
          </div>
          <div style={{ width: '36px', height: '36px', borderRadius: '8px', background: '#dbeafe', color: '#2563eb', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <ShieldCheck size={20} />
          </div>
        </div>

        <div style={{ fontSize: '0.78rem', color: '#1d4ed8', marginTop: '0.5rem', fontWeight: 600 }}>
          TDS cut by customers: <strong>Your Credit with Govt (Form 26AS)</strong>
        </div>

        <div style={{ display: 'flex', gap: '0.35rem', marginTop: '0.65rem', flexWrap: 'wrap' }}>
          <span style={{ fontSize: '0.7rem', padding: '2px 6px', background: '#ffffff', borderRadius: '4px', border: '1px solid #bfdbfe', color: '#1e40af', fontWeight: 700 }}>
            Cut by Customers: {fmtINR(aggregates.outward.tdsReceivable)}
          </span>
          <span style={{ fontSize: '0.7rem', padding: '2px 6px', background: '#ffffff', borderRadius: '4px', border: '1px solid #bfdbfe', color: '#b45309', fontWeight: 700 }}>
            Cut from Vendors: {fmtINR(aggregates.inward.tdsWithheld)}
          </span>
        </div>

        <div style={{ fontSize: '0.72rem', color: '#2563eb', opacity: 0.85, marginTop: '0.5rem' }}>
          Jobwork (1-2%) & Goods (0.1%) TDS
        </div>
      </div>
    </div>
  );
}
