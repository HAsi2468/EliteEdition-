import React from 'react';
import {
  Scale,
  ShieldCheck,
  ArrowUpRight,
  ArrowDownLeft,
  Layers,
  Truck,
  Clock,
  Download
} from 'lucide-react';
import Gstr1Table12Panel from './Gstr1Table12Panel';
import GtaFreightRcmPanel from './GtaFreightRcmPanel';
import PartyAgeingDashboard from './PartyAgeingDashboard';
import { SHOW_TABLE_12_TAB, SHOW_GTA_FREIGHT_RCM_TAB } from '../models/gstAnalysis.model';
import { useGstAnalysisViewModel } from '../viewmodels/useGstAnalysisViewModel';
import GstFilterHeader from '../views/gst/GstFilterHeader';
import GstKpiCardsTrack from '../views/gst/GstKpiCardsTrack';
import GstSummaryView from '../views/gst/GstSummaryView';
import GstOutwardSalesView from '../views/gst/GstOutwardSalesView';
import GstInwardPurchasesView from '../views/gst/GstInwardPurchasesView';
import GstTdsLedgerView from '../views/gst/GstTdsLedgerView';

export { SHOW_TABLE_12_TAB, SHOW_GTA_FREIGHT_RCM_TAB };

/**
 * MVVM View entrypoint for GST Credit, GSTR-3B Set-Off & TDS Analysis.
 * Pure presentation layer wired to `useGstAnalysisViewModel` and `src/views/gst/*`.
 */
export default function GstCreditAnalysisPanel({
  invoices = [],
  purchases = [],
  companyEntity = 'Elite Digital Prints',
  onViewInvoice,
  onViewPurchase,
  refreshData
}) {
  const { state, computed, actions } = useGstAnalysisViewModel({
    invoices,
    purchases,
    companyEntity
  });

  const tabs = [
    { id: 'summary', label: '📊 GST Summary & Calculation', icon: Scale },
    ...(SHOW_TABLE_12_TAB ? [{ id: 'table12', label: '📑 Table 12: HSN Summary', icon: Layers }] : []),
    ...(SHOW_GTA_FREIGHT_RCM_TAB ? [{ id: 'gta_rcm', label: '🚚 Freight GTA RCM (Sec 9(3))', icon: Truck }] : []),
    { id: 'outward', label: `🧾 Sales Bills (${computed.filteredInvoices.length})`, icon: ArrowUpRight },
    { id: 'inward', label: `📦 Purchase Bills (${computed.filteredPurchases.length})`, icon: ArrowDownLeft },
    { id: 'tds', label: `💳 TDS List (${computed.tdsLedger.length})`, icon: ShieldCheck },
    { id: 'ageing', label: '⏱️ Party Ageing & Reminders', icon: Clock }
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem', paddingBottom: '3rem' }}>
      <GstFilterHeader
        companyEntity={companyEntity}
        state={state}
        computed={computed}
        actions={actions}
        refreshData={refreshData}
      />

      <GstKpiCardsTrack
        aggregates={computed.aggregates}
        outwardCount={computed.filteredInvoices.length}
        inwardCount={computed.filteredPurchases.length}
      />

      {/* SUB-VIEW NAVIGATION TABS */}
      <div
        className="ent-tab-bar gst-sub-tab-bar horizontal-scroll-tabs"
        data-subtab-container="secondary"
        data-inside-tabs="true"
        role="tablist"
        aria-label="GST Sub-Views"
        style={{
          display: 'flex',
          alignItems: 'center',
          flexWrap: 'nowrap',
          gap: '0.5rem',
          borderBottom: '2px solid #e2e8f0',
          paddingBottom: '4px',
          overflowX: 'auto',
          WebkitOverflowScrolling: 'touch',
          touchAction: 'pan-x pan-y',
          overscrollBehaviorX: 'contain',
          width: '100%',
          maxWidth: '100%',
          boxSizing: 'border-box',
          scrollbarWidth: 'none',
          msOverflowStyle: 'none'
        }}
      >
        {tabs.map((tab) => {
          const active = state.activeTab === tab.id;
          const TabIcon = tab.icon;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => actions.setActiveTab(tab.id)}
              className={`gst-tab-btn ent-tab-btn ${active ? 'active selected' : ''}`}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.45rem',
                padding: '8px 16px',
                fontSize: '0.85rem',
                fontWeight: active ? 800 : 600,
                color: active ? '#4f46e5' : '#64748b',
                background: active ? '#ffffff' : 'transparent',
                border: 'none',
                borderBottom: active ? '3px solid #4f46e5' : '3px solid transparent',
                borderRadius: '6px 6px 0 0',
                cursor: 'pointer',
                whiteSpace: 'nowrap',
                flexShrink: 0,
                flex: '0 0 auto',
                minWidth: 'max-content',
                touchAction: 'manipulation',
                transition: 'all 0.15s ease'
              }}
            >
              <TabIcon size={16} />
              <span>{tab.label}</span>
            </button>
          );
        })}

        <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: '0.45rem', paddingBottom: '4px', flexShrink: 0 }}>
          <button
            type="button"
            onClick={actions.exportGstr1Json}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.35rem',
              padding: '0.42rem 0.75rem',
              borderRadius: '8px',
              border: '1px solid rgba(16, 185, 129, 0.45)',
              background: 'rgba(16, 185, 129, 0.16)',
              color: '#6ee7b7',
              fontSize: '0.76rem',
              fontWeight: 700,
              cursor: 'pointer'
            }}
          >
            <Download size={13} /> GSTR-1 JSON
          </button>
          <button
            type="button"
            onClick={actions.exportTallyXml}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.35rem',
              padding: '0.42rem 0.75rem',
              borderRadius: '8px',
              border: '1px solid rgba(56, 189, 248, 0.45)',
              background: 'rgba(56, 189, 248, 0.16)',
              color: '#93c5fd',
              fontSize: '0.76rem',
              fontWeight: 700,
              cursor: 'pointer'
            }}
          >
            <Download size={13} /> Tally Prime XML
          </button>
        </div>
      </div>

      {state.activeTab === 'summary' && (
        <GstSummaryView
          aggregates={computed.aggregates}
          rateWiseBreakdown={computed.rateWiseBreakdown}
          invoices={invoices}
          companyEntity={companyEntity}
          state={state}
          onExportExcel={actions.exportExcel}
          onViewInvoice={onViewInvoice}
          refreshData={refreshData}
        />
      )}

      {SHOW_TABLE_12_TAB && state.activeTab === 'table12' && (
        <Gstr1Table12Panel
          invoices={invoices}
          companyEntity={companyEntity}
          companyGstin="24AANFE0044M1ZG"
          refreshData={refreshData}
          isExpandable={false}
          defaultExpanded={true}
          onViewInvoice={onViewInvoice}
          syncDatePreset={state.datePreset}
          syncCustomStart={state.customStart}
          syncCustomEnd={state.customEnd}
          syncPartyType={state.partyTypeFilter}
          syncEntityFilter={state.entityFilter}
          outwardSummary={computed.aggregates.outward}
        />
      )}

      {SHOW_GTA_FREIGHT_RCM_TAB && state.activeTab === 'gta_rcm' && (
        <GtaFreightRcmPanel
          companyEntity={companyEntity}
          companyGstin="24AANFE0044M1ZG"
        />
      )}

      {state.activeTab === 'outward' && (
        <GstOutwardSalesView
          filteredInvoices={computed.filteredInvoices}
          page={state.gstTablePage}
          pageSize={state.pageSize}
          onPageChange={actions.setGstTablePage}
          onExportExcel={actions.exportExcel}
          onViewInvoice={onViewInvoice}
        />
      )}

      {state.activeTab === 'inward' && (
        <GstInwardPurchasesView
          filteredPurchases={computed.filteredPurchases}
          page={state.gstTablePage}
          pageSize={state.pageSize}
          onPageChange={actions.setGstTablePage}
          onExportExcel={actions.exportExcel}
          onViewPurchase={onViewPurchase}
        />
      )}

      {state.activeTab === 'tds' && (
        <GstTdsLedgerView
          tdsLedger={computed.tdsLedger}
          page={state.gstTablePage}
          pageSize={state.pageSize}
          onPageChange={actions.setGstTablePage}
          onExportExcel={actions.exportExcel}
        />
      )}

      {state.activeTab === 'ageing' && (
        <PartyAgeingDashboard companyEntity={companyEntity} allowCompanyFilter={false} />
      )}
    </div>
  );
}
