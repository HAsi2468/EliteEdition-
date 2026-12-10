import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Plus, Search, Filter, Download, Eye, Edit, Trash2, Scissors, Calculator, TrendingUp, DollarSign, Layers, ArrowRight, CheckCircle2, History, Package, Truck, Check, AlertCircle } from 'lucide-react';
import { api } from '../services/api';
import GarmentJobCardForm from './GarmentJobCardForm';
import GarmentJobCardPrintView from './GarmentJobCardPrintView';
import { formatDateDDMMYYYY } from '../utils/dateUtils';
import { matchSearchQuery } from '../utils/searchUtils';
import { triggerEliteAlert, triggerEliteConfirm } from './EliteModalDialog';

import PKDOrdersImportModal from './PKDOrdersImportModal';
import DateRangePicker from './DateRangePicker';
import InfiniteScrollPagination from './InfiniteScrollPagination';
import UnifiedFilterPopover from './common/UnifiedFilterPopover';
import QuickActionMenu from './common/QuickActionMenu';
import { EntityBrandBadge } from './common/EntityBrandBadge';

const PIPELINE_STAGES = [
  { stage_number: 1, key: '1_fabric_order', name: 'Fabric Order', icon: '🧵', color: '#60a5fa', desc: 'Fabric Procurement & Requisition' },
  { stage_number: 2, key: '2_fabric_checking', name: 'Fabric Checking', icon: '🔍', color: '#818cf8', desc: 'Defect Inspection & Shading' },
  { stage_number: 3, key: '3_cutting', name: 'Cutting', icon: '✂️', color: '#c084fc', desc: 'Laying & Pattern Cutting' },
  { stage_number: 4, key: '4_stitching', name: 'Stitching', icon: '🪡', color: '#f472b6', desc: 'Tailor Assembly & Seam Stitching' },
  { stage_number: 5, key: '5_garment_checking', name: 'Garment Checking', icon: '🔎', color: '#fb7185', desc: 'Quality Audit & Thread Trimming' },
  { stage_number: 6, key: '6_press_and_pack', name: 'Press & Pack', icon: '📦', color: '#fbbf24', desc: 'Steam Pressing & Poly Bagging' },
  { stage_number: 7, key: '7_in_rack', name: 'In Rack', icon: '🗄️', color: '#34d399', desc: 'Finished Goods Rack Storage' },
  { stage_number: 8, key: '8_delivery', name: 'Delivery', icon: '🚚', color: '#10b981', desc: 'Final Dispatch & Delivery' }
];

const tThStyle = {
  padding: '10px 12px',
  fontWeight: 700,
  fontSize: '0.78rem',
  color: 'var(--text-muted, #64748b)',
  borderBottom: '1px solid var(--border-light, #e2e8f0)',
  whiteSpace: 'nowrap'
};

const tTdStyle = {
  padding: '10px 12px',
  fontSize: '0.82rem',
  color: 'var(--text-primary, #0f172a)',
  verticalAlign: 'middle'
};

const actionBtnStyle = {
  padding: '4px 8px',
  borderRadius: '6px',
  border: '1px solid var(--border-light, #e2e8f0)',
  background: 'transparent',
  cursor: 'pointer',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  color: 'var(--text-primary, #0f172a)'
};

const modalLabelStyle = {
  fontSize: '0.75rem',
  fontWeight: 700,
  color: 'var(--text-muted, #64748b)',
  display: 'block',
  marginBottom: '4px'
};

const modalInputStyle = {
  width: '100%',
  padding: '8px 10px',
  borderRadius: '6px',
  border: '1px solid var(--border-light, #e2e8f0)',
  fontSize: '0.85rem',
  background: 'var(--bg-card, #ffffff)',
  color: 'var(--text-primary, #0f172a)'
};

export default function GarmentJobCardDashboard() {
  const [cards, setCards] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [loadingMore, setLoadingMore] = useState(false);

  // Filters
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [datePreset, setDatePreset] = useState('all');
  const [dateStart, setDateStart] = useState('');
  const [dateEnd, setDateEnd] = useState('');
  const [customDateStart, setCustomDateStart] = useState('');
  const [customDateEnd, setCustomDateEnd] = useState('');
  const [garmentFilters, setGarmentFilters] = useState({ status: [], stage: [], vendor: [], design: [] });
  const [designFilter, setDesignFilter] = useState('');
  const [vendorFilter, setVendorFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [stageFilter, setStageFilter] = useState('All');

  // Debounce search input for silky smooth typing and zero lag
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search);
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  // Analytics State
  const [analytics, setAnalytics] = useState({
    summary: { totalJobs: 0, totalPieces: 0, totalFabricCost: 0, totalStitchingCost: 0, grandTotalCost: 0, avgCostPerPiece: 0 },
    designAnalytics: []
  });

  // Modal States
  const [showForm, setShowForm] = useState(false);
  const [showPKDImportModal, setShowPKDImportModal] = useState(false);
  const [showCuttingReport, setShowCuttingReport] = useState(false);
  const [editingCard, setEditingCard] = useState(null);
  const [printCard, setPrintCard] = useState(null);
  
  // Pipeline Stage Transition & History States
  const [transitionCard, setTransitionCard] = useState(null);
  const [historyCard, setHistoryCard] = useState(null);
  const [advancing, setAdvancing] = useState(false);

  // Transition Modal Form State
  const [transPcs, setTransPcs] = useState(0);
  const [transDefects, setTransDefects] = useState(0);
  const [transOperator, setTransOperator] = useState('');
  const [transRack, setTransRack] = useState('');
  const [transRemarks, setTransRemarks] = useState('');
  const [transUserName, setTransUserName] = useState('');

  // Active Sub View
  const [activeTab, setActiveTab] = useState('list'); // 'list' or 'analytics'

  const pageRef = useRef(page);
  pageRef.current = page;
  const loadingMoreRef = useRef(false);

  const fetchCards = useCallback(async (isSilent = false, targetPage = 1) => {
    if (!isSilent && cards.length === 0) setLoading(true);
    setError('');
    try {
      const effectivePage = targetPage;
      const effectiveStatus = garmentFilters.status && garmentFilters.status.length > 0 ? garmentFilters.status.join(',') : (statusFilter !== 'All' ? statusFilter : undefined);
      const effectiveStage = garmentFilters.stage && garmentFilters.stage.length > 0 ? garmentFilters.stage.join(',') : (stageFilter !== 'All' ? stageFilter : undefined);
      const effectiveVendor = garmentFilters.vendor && garmentFilters.vendor.length > 0 ? garmentFilters.vendor.join(',') : (vendorFilter || undefined);
      const effectiveDesign = garmentFilters.design && garmentFilters.design.length > 0 ? garmentFilters.design.join(',') : (designFilter || undefined);

      const res = await api.getGarmentJobCards({
        search: debouncedSearch,
        dateStart,
        dateEnd,
        design_number: effectiveDesign,
        vendor_name: effectiveVendor,
        status: effectiveStatus,
        stage: effectiveStage,
        page: effectivePage,
        limit: 25
      });
      if (res && res.success) {
        setCards(res.data || []);
        setTotal(res.total || 0);
        setPages(res.pages || 1);
        setPage(targetPage);
        pageRef.current = targetPage;
      }
    } catch (err) {
      if (!isSilent) setError(err.message || 'Failed to load garment job cards.');
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, dateStart, dateEnd, garmentFilters, designFilter, vendorFilter, statusFilter, stageFilter]);

  const loadMore = useCallback(async () => {
    if (loadingMoreRef.current || pageRef.current >= pages) return;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    try {
      const nextPage = pageRef.current + 1;
      const effectiveStatus = garmentFilters.status && garmentFilters.status.length > 0 ? garmentFilters.status.join(',') : (statusFilter !== 'All' ? statusFilter : undefined);
      const effectiveStage = garmentFilters.stage && garmentFilters.stage.length > 0 ? garmentFilters.stage.join(',') : (stageFilter !== 'All' ? stageFilter : undefined);
      const effectiveVendor = garmentFilters.vendor && garmentFilters.vendor.length > 0 ? garmentFilters.vendor.join(',') : (vendorFilter || undefined);
      const effectiveDesign = garmentFilters.design && garmentFilters.design.length > 0 ? garmentFilters.design.join(',') : (designFilter || undefined);

      const res = await api.getGarmentJobCards({
        search: debouncedSearch,
        dateStart,
        dateEnd,
        design_number: effectiveDesign,
        vendor_name: effectiveVendor,
        status: effectiveStatus,
        stage: effectiveStage,
        page: nextPage,
        limit: 25
      });
      if (res && res.success && res.data && res.data.length > 0) {
        setCards(prev => {
          const map = new Map();
          prev.forEach(c => map.set(c._id || c.id, c));
          res.data.forEach(c => map.set(c._id || c.id, c));
          return Array.from(map.values());
        });
        setPage(nextPage);
        pageRef.current = nextPage;
        if (res.pages) setPages(res.pages);
        if (res.total !== undefined) setTotal(res.total);
      }
    } catch (e) {
      console.warn('Failed to load more garment job cards:', e);
    } finally {
      loadingMoreRef.current = false;
      setLoadingMore(false);
    }
  }, [pages, debouncedSearch, dateStart, dateEnd, garmentFilters, designFilter, vendorFilter, statusFilter, stageFilter]);

  const fetchAnalytics = useCallback(async () => {
    try {
      const effectiveDesign = garmentFilters.design && garmentFilters.design.length > 0 ? garmentFilters.design.join(',') : (designFilter || undefined);
      const res = await api.getGarmentJobCardAnalytics({
        dateStart,
        dateEnd,
        design_number: effectiveDesign
      });
      if (res && res.success) {
        setAnalytics({
          summary: res.summary || {},
          designAnalytics: res.designAnalytics || []
        });
      }
    } catch (e) {
      console.warn('Failed to load garment analytics', e);
    }
  }, [dateStart, dateEnd, garmentFilters.design, designFilter]);

  const garmentFilterCategories = React.useMemo(() => [
    {
      id: 'status',
      name: 'Status',
      multi: true,
      options: [
        { value: 'Pending', label: 'Pending' },
        { value: 'In Production', label: 'In Production' },
        { value: 'Completed', label: 'Completed' }
      ]
    },
    {
      id: 'stage',
      name: 'Pipeline Stage',
      multi: true,
      options: PIPELINE_STAGES.map(s => ({ value: String(s.stage_number), label: `${s.icon} ${s.name}` }))
    },
    {
      id: 'vendor',
      name: 'Vendor',
      multi: true,
      options: Array.from(new Set(cards.map(c => c.vendor_details?.vendor_name).filter(Boolean))).sort().map(v => ({ value: v, label: v }))
    },
    {
      id: 'design',
      name: 'Design Number',
      multi: true,
      options: Array.from(new Set(cards.map(c => c.design_number).filter(Boolean))).sort().map(d => ({ value: d, label: d }))
    }
  ], [cards]);

  useEffect(() => {
    fetchCards();
    fetchAnalytics();
  }, [fetchCards, fetchAnalytics]);

  const openTransitionModal = (card) => {
    const currentStageNo = card.current_stage || 1;
    setTransitionCard(card);
    setTransPcs(card.total_pieces || 0);
    setTransDefects(0);
    setTransOperator('');
    setTransRack('');
    setTransRemarks('');
    setTransUserName(localStorage.getItem('userName') || 'Operator');
  };

  const handleAdvanceStageSubmit = async (e) => {
    e.preventDefault();
    if (!transitionCard) return;
    setAdvancing(true);
    try {
      const res = await api.advanceGarmentJobCardStage(transitionCard._id, {
        pcs_completed: transPcs,
        defect_pcs: transDefects,
        operator_name: transOperator,
        rack_number: transRack,
        remarks: transRemarks,
        user_name: transUserName
      });
      if (res && res.success) {
        triggerEliteAlert('Stage Advanced!', res.message || 'Job Card successfully moved to next stage.', 'success');
        setTransitionCard(null);
        fetchCards();
        fetchAnalytics();
      }
    } catch (err) {
      triggerEliteAlert('Advance Failed', err.message || 'Failed to advance stage.', 'error');
    } finally {
      setAdvancing(false);
    }
  };

  const handleDelete = async (id, jobNo) => {
    const confirmed = await triggerEliteConfirm({
      title: 'Delete Garment Job Card',
      message: `Are you sure you want to delete Garment Job Card "${jobNo}"?`,
      confirmText: 'Delete Job Card',
      type: 'danger'
    });
    if (!confirmed) return;
    try {
      await api.deleteGarmentJobCard(id);
      fetchCards();
      fetchAnalytics();
    } catch (err) {
      triggerEliteAlert('Delete Failed', err.message || 'Failed to delete job card.', 'error');
    }
  };

  const handleExportCSV = () => {
    if (!cards.length) {
      triggerEliteAlert('Export Notice', 'No job card data available to export.', 'warning');
      return;
    }
    
    const headers = [
      'Job Number', 'Date', 'Design Number', 'Label', 'Current Stage No', 'Current Stage Name', 'Status',
      'Total Pieces', 'Total Fabric Cost (INR)', 'Total Processing Cost (INR)',
      'Overhead Cost (INR)', 'Grand Total Cost (INR)', 'Final Unit Cost (INR/Pc)'
    ];

    const rows = cards.map(c => [
      `"${c.job_number || ''}"`,
      `"${c.date || ''}"`,
      `"${c.design_number || ''}"`,
      `"${c.label || ''}"`,
      c.current_stage || 1,
      `"${c.current_stage_name || 'Fabric Order'}"`,
      `"${c.status || ''}"`,
      c.total_pieces || 0,
      (c.total_fabric_cost || 0).toFixed(2),
      (c.total_stitching_cost || 0).toFixed(2),
      (c.overhead_cost || 0).toFixed(2),
      (c.grand_total_cost || 0).toFixed(2),
      (c.final_cost_per_pc || 0).toFixed(2)
    ]);

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `Garment_Job_Cards_Report_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const { summary, designAnalytics } = analytics;

  return (
    <div style={{ padding: '0.85rem 1.25rem', display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
      {/* ── TIER 1: UNIFIED GLASS SCREEN HEADER ── */}
      <div className="glass-screen-header">
        <div className="glass-title-capsule">
          <Scissors size={20} color="#c084fc" />
          <span style={{ fontSize: '1.25rem', fontWeight: 800, color: '#ffffff', letterSpacing: '-0.02em' }}>
            Stitching Production
          </span>
          <EntityBrandBadge entityId="Elite Stitching" />
        </div>

        {/* Entry Buttons Top in Header */}
        <div style={{ display: 'flex', gap: '0.6rem', alignItems: 'center', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() => { setEditingCard(null); setShowForm(true); }}
            className="glass-btn-primary"
            style={{
              padding: '0.55rem 1.1rem', borderRadius: '8px',
              background: 'linear-gradient(135deg, rgba(79, 70, 229, 0.9), rgba(99, 102, 241, 0.85))', color: '#fff',
              fontSize: '0.84rem', fontWeight: 700, border: '1px solid rgba(255, 255, 255, 0.15)', cursor: 'pointer',
              display: 'flex', alignItems: 'center', gap: '6px',
              boxShadow: '0 4px 14px rgba(79, 70, 229, 0.35)'
            }}
          >
            <Plus size={15} /> New Garment Job Card
          </button>
          <button
            type="button"
            onClick={() => setShowPKDImportModal(true)}
            className="glass-subtab-btn"
            style={{ padding: '0.55rem 0.9rem', fontSize: '0.82rem' }}
          >
            📥 Import PKD
          </button>
          <button
            type="button"
            onClick={() => setShowCuttingReport(prev => !prev)}
            className="glass-subtab-btn"
            style={{ padding: '0.55rem 0.9rem', fontSize: '0.82rem', borderColor: showCuttingReport ? '#c084fc' : undefined }}
          >
            ✂️ Cutting Report
          </button>
          <button
            type="button"
            onClick={handleExportCSV}
            className="glass-subtab-btn"
            style={{ padding: '0.55rem 0.9rem', fontSize: '0.82rem' }}
          >
            <Download size={14} color="#38bdf8" /> Export CSV
          </button>
          <QuickActionMenu />
        </div>
      </div>

      {showPKDImportModal && (
        <PKDOrdersImportModal
          onClose={() => setShowPKDImportModal(false)}
          onImportSuccess={() => {
            fetchCards();
            fetchAnalytics();
          }}
        />
      )}

      {/* Cutting Report Panel (Size-Wise Pieces & Fabric Consumed — C-045) */}
      {showCuttingReport && (
        <div style={{ background: 'var(--bg-card, #ffffff)', border: '1px solid #c084fc', borderRadius: '12px', padding: '1rem 1.25rem', boxShadow: '0 4px 16px rgba(192,132,252,0.12)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem', flexWrap: 'wrap', gap: '0.5rem' }}>
            <div>
              <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 800, color: 'var(--text-primary, #0f172a)' }}>
                ✂️ Size-Wise Cutting &amp; Fabric Consumption Report
              </h3>
              <div style={{ fontSize: '0.76rem', color: 'var(--text-muted, #64748b)' }}>
                Breakdown across {cards.length} loaded Garment Job Cards (XS to 6XL pieces &amp; fabric usage)
              </div>
            </div>
            <button type="button" onClick={() => setShowCuttingReport(false)} className="btn-secondary" style={{ padding: '4px 10px', fontSize: '0.76rem' }}>
              Close
            </button>
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', minWidth: '820px', borderCollapse: 'collapse', fontSize: '0.78rem' }}>
              <thead>
                <tr style={{ background: 'rgba(192,132,252,0.12)', borderBottom: '2px solid rgba(192,132,252,0.35)' }}>
                  <th style={{ textAlign: 'left', padding: '7px 8px' }}>Job #</th>
                  <th style={{ textAlign: 'left', padding: '7px 8px' }}>Design</th>
                  <th style={{ textAlign: 'center', padding: '7px 6px' }}>XS</th>
                  <th style={{ textAlign: 'center', padding: '7px 6px' }}>S</th>
                  <th style={{ textAlign: 'center', padding: '7px 6px' }}>M</th>
                  <th style={{ textAlign: 'center', padding: '7px 6px' }}>L</th>
                  <th style={{ textAlign: 'center', padding: '7px 6px' }}>XL</th>
                  <th style={{ textAlign: 'center', padding: '7px 6px' }}>2XL</th>
                  <th style={{ textAlign: 'center', padding: '7px 6px' }}>3XL+</th>
                  <th style={{ textAlign: 'right', padding: '7px 8px', color: '#0284c7' }}>Total Pcs</th>
                  <th style={{ textAlign: 'right', padding: '7px 8px', color: '#059669' }}>Fabric Used</th>
                </tr>
              </thead>
              <tbody>
                {cards.map((c, idx) => {
                  const sr = c.size_ratios || {};
                  const x3Plus = (Number(sr.xl3_46) || 0) + (Number(sr.xl4_48) || 0) + (Number(sr.xl5_50) || 0) + (Number(sr.xl6_52) || 0);
                  const fabricQty = Array.isArray(c.fabric_details)
                    ? c.fabric_details.reduce((s, f) => s + (Number(f.purchase_qty) || ((Number(f.consumption) || 0) * (Number(c.total_pieces) || 0))), 0)
                    : 0;
                  return (
                    <tr key={c._id || idx} style={{ borderBottom: '1px solid var(--border-color, #f1f5f9)' }}>
                      <td style={{ padding: '6px 8px', fontWeight: 700 }}>{c.job_number}</td>
                      <td style={{ padding: '6px 8px' }}>{c.design_number || '—'}</td>
                      <td style={{ padding: '6px', textAlign: 'center' }}>{sr.xs_34 || 0}</td>
                      <td style={{ padding: '6px', textAlign: 'center' }}>{sr.s_36 || 0}</td>
                      <td style={{ padding: '6px', textAlign: 'center' }}>{sr.m_38 || 0}</td>
                      <td style={{ padding: '6px', textAlign: 'center' }}>{sr.l_40 || 0}</td>
                      <td style={{ padding: '6px', textAlign: 'center' }}>{sr.xl_42 || 0}</td>
                      <td style={{ padding: '6px', textAlign: 'center' }}>{sr.xl2_44 || 0}</td>
                      <td style={{ padding: '6px', textAlign: 'center' }}>{x3Plus}</td>
                      <td style={{ padding: '6px 8px', textAlign: 'right', fontWeight: 800, color: '#0284c7' }}>{c.total_pieces || 0}</td>
                      <td style={{ padding: '6px 8px', textAlign: 'right', fontWeight: 700, color: '#059669' }}>{fabricQty.toFixed(1)} mtr (₹{(c.total_fabric_cost || 0).toLocaleString('en-IN')})</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ── TIER 2: SUB-SCREENS BUTTONS (PIPELINE STAGES) ── */}
      <div className="glass-subtabs-bar" style={{ marginTop: '0.2rem' }}>
        <button
          type="button"
          onClick={() => { setStageFilter('All'); setPage(1); }}
          className={`glass-subtab-btn ${stageFilter === 'All' ? 'active' : ''}`}
        >
          <span>All Stages ({summary.totalJobs || 0})</span>
        </button>
        {PIPELINE_STAGES.map(stage => {
          const isActive = stageFilter === String(stage.stage_number);
          const count = cards.filter(c => Number(c.current_stage) === Number(stage.stage_number)).length;
          return (
            <button
              key={stage.stage_number}
              type="button"
              onClick={() => { setStageFilter(isActive ? 'All' : String(stage.stage_number)); setPage(1); }}
              className={`glass-subtab-btn ${isActive ? 'active' : ''}`}
            >
              <span>{stage.icon} {stage.stage_number}. {stage.name}</span>
              {count > 0 && (
                <span style={{
                  fontSize: '0.68rem',
                  fontWeight: 800,
                  padding: '1px 6px',
                  borderRadius: '6px',
                  background: 'rgba(255, 255, 255, 0.15)',
                  color: '#ffffff',
                  marginLeft: '4px'
                }}>
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* ── TIER 3: HORIZONTAL CALCULATION CARDS SCROLL TRACK ── */}
      <div className="glass-scroll-track" style={{ marginTop: '0.2rem' }}>
        <div className="glass-calc-card">
          <span className="glass-calc-title">Total Jobs</span>
          <span className="glass-calc-value" style={{ color: '#ffffff' }}>{summary.totalJobs || 0}</span>
          <span className="glass-calc-sub">Active Production Lots</span>
        </div>

        <div className="glass-calc-card">
          <span className="glass-calc-title">Total Garments</span>
          <span className="glass-calc-value" style={{ color: '#38bdf8' }}>{summary.totalPieces || 0} Pcs</span>
          <span className="glass-calc-sub">Manufactured Volume</span>
        </div>

        <div className="glass-calc-card">
          <span className="glass-calc-title">Fabric Expense</span>
          <span className="glass-calc-value" style={{ color: '#34d399' }}>₹{(summary.totalFabricCost || 0).toLocaleString('en-IN')}</span>
          <span className="glass-calc-sub">Raw Material Cost</span>
        </div>

        <div className="glass-calc-card">
          <span className="glass-calc-title">Stitching &amp; Labor</span>
          <span className="glass-calc-value" style={{ color: '#c084fc' }}>₹{(summary.totalStitchingCost || 0).toLocaleString('en-IN')}</span>
          <span className="glass-calc-sub">Vendor Operations</span>
        </div>

        <div className="glass-calc-card">
          <span className="glass-calc-title">Avg Cost / Piece</span>
          <span className="glass-calc-value" style={{ color: '#fbbf24' }}>
            ₹{summary.totalPieces > 0 ? (((summary.totalFabricCost || 0) + (summary.totalStitchingCost || 0)) / summary.totalPieces).toFixed(1) : 0}
          </span>
          <span className="glass-calc-sub">Average Production Cost</span>
        </div>
      </div>

      {/* Main Filter Bar */}
      <div style={{
        background: 'var(--bg-card, #1f2937)',
        padding: '1rem',
        borderRadius: '10px',
        border: '1px solid var(--border-light)',
        display: 'flex',
        flexWrap: 'wrap',
        gap: '0.75rem',
        alignItems: 'center'
      }}>
        <div style={{ flex: '1 1 200px', display: 'flex', alignItems: 'center', background: 'var(--bg-main, #111827)', border: '1px solid var(--border-light)', borderRadius: '6px', padding: '0.4rem 0.65rem' }}>
          <Search size={16} color="var(--text-muted)" style={{ marginRight: '0.4rem' }} />
          <input
            type="text"
            placeholder="Search Job No, Design No, Label..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            style={{ background: 'none', border: 'none', color: 'var(--text-primary)', outline: 'none', fontSize: '0.85rem', width: '100%' }}
          />
        </div>

        <DateRangePicker
          preset={datePreset}
          align="right"
          onChange={({ preset: p, dateStart: ds, dateEnd: de }) => {
            setDatePreset(p);
            setDateStart(ds);
            setDateEnd(de);
          }}
          customStart={customDateStart}
          customEnd={customDateEnd}
          onCustomChange={(s, e) => {
            setCustomDateStart(s);
            setCustomDateEnd(e);
          }}
        />

        {/* Unified Filters Popover */}
        <UnifiedFilterPopover
          categories={garmentFilterCategories}
          activeFilters={garmentFilters}
          onChange={setGarmentFilters}
          placeholder="Filters"
        />
      </div>

      {/* Tab Switcher */}
      <div style={{ display: 'flex', borderBottom: '1px solid var(--border-light)', gap: '1rem' }}>
        <button
          onClick={() => setActiveTab('list')}
          style={{
            background: 'none',
            border: 'none',
            borderBottom: activeTab === 'list' ? '2px solid var(--primary)' : '2px solid transparent',
            color: activeTab === 'list' ? 'var(--primary)' : 'var(--text-muted)',
            fontWeight: 700,
            padding: '0.6rem 0.5rem',
            cursor: 'pointer',
            fontSize: '0.9rem'
          }}
        >
          Garment Job Cards ({total})
        </button>
        <button
          onClick={() => setActiveTab('analytics')}
          style={{
            background: 'none',
            border: 'none',
            borderBottom: activeTab === 'analytics' ? '2px solid var(--primary)' : '2px solid transparent',
            color: activeTab === 'analytics' ? 'var(--primary)' : 'var(--text-muted)',
            fontWeight: 700,
            padding: '0.6rem 0.5rem',
            cursor: 'pointer',
            fontSize: '0.9rem'
          }}
        >
          Design Unit Cost Analytics ({designAnalytics.length})
        </button>
      </div>

      {/* Main Table Content */}
      {activeTab === 'list' ? (
        <div style={{ background: 'var(--bg-card, #1f2937)', borderRadius: '10px', border: '1px solid var(--border-light)', overflow: 'hidden' }}>
          {loading ? (
            <div style={{ padding: '3rem', textAlign: 'center', color: 'var(--text-muted)' }}>Loading Garment Job Cards...</div>
          ) : error ? (
            <div style={{ padding: '2rem', textAlign: 'center', color: '#f87171' }}>{error}</div>
          ) : cards.length === 0 ? (
            <div style={{ padding: '3.5rem 1.5rem', textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '1rem' }}>
              <div style={{ width: 54, height: 54, borderRadius: '50%', background: 'rgba(79, 70, 229, 0.1)', color: '#4f46e5', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <Scissors size={26} />
              </div>
              <div>
                <h4 style={{ fontSize: '1rem', fontWeight: 800, color: 'var(--text-primary)', margin: 0 }}>No Garment Job Cards Found</h4>
                <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', margin: '4px 0 0' }}>Get started by clicking "+ New Garment Job Card" in the header above.</p>
              </div>
            </div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
                <thead>
                  <tr style={{ background: 'rgba(255,255,255,0.03)', textAlign: 'left', color: 'var(--text-muted)' }}>
                    <th style={tThStyle}>Job Card #</th>
                    <th style={tThStyle}>Design & Label</th>
                    <th style={tThStyle}>Current Production Stage (8 Steps)</th>
                    <th style={tThStyle}>Status</th>
                    <th style={tThStyle}>Volume</th>
                    <th style={tThStyle}>Grand Total</th>
                    <th style={tThStyle}>Cost / Pc</th>
                    <th style={{ ...tThStyle, textAlign: 'right' }}>Stage Action</th>
                  </tr>
                </thead>
                <tbody>
                  {cards
                    .filter(c => matchSearchQuery(c, search, ['job_number', 'design_number', 'label', 'vendor_name', 'finishing', 'status', 'current_stage_name']))
                    .map((c) => {
                      const curStageNo = c.current_stage || 1;
                      const curStageObj = PIPELINE_STAGES.find(s => s.stage_number === curStageNo) || PIPELINE_STAGES[0];
                      const nextStageObj = PIPELINE_STAGES.find(s => s.stage_number === curStageNo + 1);

                      return (
                        <tr key={c._id} style={{ borderBottom: '1px solid var(--border-light)' }}>
                          <td style={{ ...tTdStyle }}>
                            <div style={{ fontWeight: 800, color: 'var(--primary)', fontSize: '0.9rem' }}>{c.job_number}</div>
                            <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>{formatDateDDMMYYYY(c.date)}</div>
                          </td>

                          <td style={tTdStyle}>
                            <div style={{ fontWeight: 700 }}>{c.design_number || '—'}</div>
                            <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>{c.label || 'No Label'}</div>
                          </td>

                          {/* 8-Stage Visual Stepper Column */}
                          <td style={{ ...tTdStyle, minWidth: '280px' }}>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                                <span style={{
                                  padding: '0.2rem 0.5rem',
                                  borderRadius: '12px',
                                  fontSize: '0.72rem',
                                  fontWeight: 800,
                                  background: `${curStageObj.color}25`,
                                  color: curStageObj.color,
                                  border: `1px solid ${curStageObj.color}50`
                                }}>
                                  {curStageObj.icon} Stage {curStageNo}/8: {curStageObj.name}
                                </span>
                                {c.stage_history && c.stage_history.length > 0 && (
                                  <button
                                    title="View Stage Audit Trail History"
                                    onClick={() => setHistoryCard(c)}
                                    style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#60a5fa', display: 'flex', alignItems: 'center', gap: '0.2rem', fontSize: '0.7rem', fontWeight: 600 }}
                                  >
                                    <History size={12} /> Log ({c.stage_history.length})
                                  </button>
                                )}
                              </div>

                              {/* Visual Stepper Dots */}
                              <div style={{ display: 'flex', alignItems: 'center', gap: '0.25rem', marginTop: '0.1rem' }}>
                                {PIPELINE_STAGES.map((s) => {
                                  const isCompleted = s.stage_number < curStageNo;
                                  const isCurrent = s.stage_number === curStageNo;
                                  return (
                                    <div
                                      key={s.stage_number}
                                      title={`Stage ${s.stage_number}: ${s.name}`}
                                      style={{
                                        flex: 1,
                                        height: '6px',
                                        borderRadius: '3px',
                                        background: isCompleted ? '#10b981' : isCurrent ? s.color : 'rgba(255,255,255,0.1)',
                                        boxShadow: isCurrent ? `0 0 8px ${s.color}` : 'none'
                                      }}
                                    />
                                  );
                                })}
                              </div>
                            </div>
                          </td>

                          <td style={tTdStyle}>
                            <span style={{
                              padding: '0.2rem 0.5rem',
                              borderRadius: '12px',
                              fontSize: '0.72rem',
                              fontWeight: 700,
                              background: c.status === 'Completed' ? 'rgba(16,185,129,0.15)' : 'rgba(245,158,11,0.15)',
                              color: c.status === 'Completed' ? '#34d399' : '#fbbf24'
                            }}>
                              {c.status}
                            </span>
                          </td>

                          <td style={{ ...tTdStyle, fontWeight: 700 }}>{c.total_pieces || 0} Pcs</td>
                          <td style={{ ...tTdStyle, fontWeight: 800, color: '#60a5fa' }}>₹{(c.grand_total_cost || 0).toFixed(2)}</td>
                          <td style={{ ...tTdStyle, fontWeight: 900, color: '#fbbf24' }}>₹{(c.final_cost_per_pc || 0).toFixed(2)}</td>

                          {/* Stage Advance Action Button */}
                          <td style={{ ...tTdStyle, textAlign: 'right' }}>
                            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
                              {curStageNo < 8 ? (
                                <button
                                  onClick={() => openTransitionModal(c)}
                                  style={{
                                    background: `linear-gradient(135deg, ${nextStageObj ? nextStageObj.color : '#3b82f6'}, #1d4ed8)`,
                                    border: 'none',
                                    color: '#fff',
                                    padding: '0.35rem 0.75rem',
                                    borderRadius: '6px',
                                    fontWeight: 700,
                                    fontSize: '0.75rem',
                                    cursor: 'pointer',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '0.3rem',
                                    boxShadow: '0 2px 6px rgba(0,0,0,0.2)'
                                  }}
                                >
                                  <span>Send to Stage {curStageNo + 1} ({nextStageObj ? nextStageObj.name : ''})</span>
                                  <ArrowRight size={13} />
                                </button>
                              ) : (
                                <span style={{ fontSize: '0.72rem', fontWeight: 800, color: '#10b981', display: 'inline-flex', alignItems: 'center', gap: '0.2rem' }}>
                                  <CheckCircle2 size={14} /> Delivered
                                </span>
                              )}

                              <button
                                title="Print Paper Job Card"
                                onClick={() => setPrintCard(c)}
                                style={actionBtnStyle}
                              >
                                <Eye size={14} color="#34d399" />
                              </button>
                              <button
                                title="Edit Job Card"
                                onClick={() => { setEditingCard(c); setShowForm(true); }}
                                style={actionBtnStyle}
                              >
                                <Edit size={14} color="#60a5fa" />
                              </button>
                              <button
                                title="Delete"
                                onClick={() => handleDelete(c._id, c.job_number)}
                                style={actionBtnStyle}
                              >
                                <Trash2 size={14} color="#f87171" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>
          )}

          {/* Infinite Scroll & Pagination */}
          <InfiniteScrollPagination
            hasMore={page < pages}
            loading={loading && cards.length === 0}
            loadingMore={loadingMore}
            onLoadMore={loadMore}
            page={page}
            pages={pages}
            total={total}
            currentCount={cards.length}
            itemName="garment job cards"
            onPrevPage={() => {
              const prevPage = Math.max(1, page - 1);
              fetchCards(false, prevPage);
            }}
            onNextPage={() => {
              if (page < pages) {
                loadMore();
              }
            }}
          />
        </div>
      ) : (
        /* Design Unit Cost Analytics Matrix */
        <div style={{ background: 'var(--bg-card, #1f2937)', borderRadius: '10px', border: '1px solid var(--border-light)', padding: '1rem', overflowX: 'auto' }}>
          <h3 style={{ fontSize: '1rem', fontWeight: 800, color: 'var(--text-primary)', margin: '0 0 1rem 0' }}>
            📊 Design-wise Average Manufacturing Cost Matrix
          </h3>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
            <thead>
              <tr style={{ background: 'rgba(255,255,255,0.03)', textAlign: 'left', color: 'var(--text-muted)' }}>
                <th style={tThStyle}>Design Number</th>
                <th style={tThStyle}>Job Cards Count</th>
                <th style={tThStyle}>Total Volume (Pcs)</th>
                <th style={tThStyle}>Cumulative Total Cost</th>
                <th style={tThStyle}>Average Cost / Piece</th>
              </tr>
            </thead>
            <tbody>
              {designAnalytics.length === 0 ? (
                <tr>
                  <td colSpan={5} style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                    No design analytics recorded.
                  </td>
                </tr>
              ) : (
                designAnalytics.map((d, i) => (
                  <tr key={i} style={{ borderBottom: '1px solid var(--border-light)' }}>
                    <td style={{ ...tTdStyle, fontWeight: 800 }}>{d.design_number}</td>
                    <td style={tTdStyle}>{d.job_count} Jobs</td>
                    <td style={{ ...tTdStyle, fontWeight: 700 }}>{d.total_pcs} Pcs</td>
                    <td style={{ ...tTdStyle, fontWeight: 800, color: '#60a5fa' }}>₹{d.total_cost.toLocaleString('en-IN')}</td>
                    <td style={{ ...tTdStyle, fontWeight: 900, color: '#fbbf24' }}>₹{d.avg_cost_per_pc.toFixed(2)} / Pc</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Stage Transition Modal */}
      {transitionCard && (
        <div style={{
          position: 'fixed',
          top: 0, left: 0, right: 0, bottom: 0,
          background: 'rgba(0, 0, 0, 0.75)',
          backdropFilter: 'blur(4px)',
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'center',
          zIndex: 1100,
          padding: '1rem'
        }}>
          <div style={{
            background: 'var(--bg-card, #1f2937)',
            border: '1px solid var(--border-light)',
            borderRadius: '12px',
            width: '100%',
            maxWidth: '520px',
            boxShadow: 'var(--shadow-xl)',
            overflow: 'hidden'
          }}>
            {/* Modal Header */}
            <div style={{
              background: 'linear-gradient(135deg, rgba(59,130,246,0.2), rgba(16,185,129,0.2))',
              padding: '1.25rem 1.5rem',
              borderBottom: '1px solid var(--border-light)',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center'
            }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 800, color: 'var(--text-primary)' }}>
                  🔄 Advance Production Stage
                </h3>
                <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                  Garment Job Card: #{transitionCard.job_number} (Design: {transitionCard.design_number || 'N/A'})
                </span>
              </div>
              <button
                onClick={() => setTransitionCard(null)}
                style={{ background: 'none', border: 'none', color: 'var(--text-muted)', fontSize: '1.2rem', cursor: 'pointer' }}
              >
                ✕
              </button>
            </div>

            {/* Modal Body / Form */}
            <form onSubmit={handleAdvanceStageSubmit} style={{ padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              {/* From -> To Stage Banner */}
              {(() => {
                const curNo = transitionCard.current_stage || 1;
                const fromObj = PIPELINE_STAGES.find(s => s.stage_number === curNo) || PIPELINE_STAGES[0];
                const targetObj = PIPELINE_STAGES.find(s => s.stage_number === curNo + 1) || PIPELINE_STAGES[curNo - 1];

                return (
                  <div style={{
                    background: 'var(--bg-main, #111827)',
                    padding: '0.85rem',
                    borderRadius: '8px',
                    border: '1px solid var(--border-light)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '0.5rem'
                  }}>
                    <div style={{ textAlign: 'center', flex: 1 }}>
                      <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>Current Stage</span>
                      <div style={{ fontWeight: 800, color: fromObj.color, fontSize: '0.9rem', marginTop: '0.1rem' }}>
                        {fromObj.icon} {fromObj.stage_number}. {fromObj.name}
                      </div>
                    </div>

                    <ArrowRight size={20} color="var(--primary)" />

                    <div style={{ textAlign: 'center', flex: 1 }}>
                      <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>Target Stage</span>
                      <div style={{ fontWeight: 800, color: targetObj.color, fontSize: '0.9rem', marginTop: '0.1rem' }}>
                        {targetObj.icon} {targetObj.stage_number}. {targetObj.name}
                      </div>
                    </div>
                  </div>
                );
              })()}

              <div className="responsive-form-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.85rem' }}>
                <div>
                  <label style={modalLabelStyle}>Passed / Completed Pcs *</label>
                  <input
                    type="number"
                    required
                    min="1"
                    value={transPcs}
                    onChange={e => setTransPcs(e.target.value)}
                    style={modalInputStyle}
                  />
                </div>

                <div>
                  <label style={modalLabelStyle}>Defect / Rejected Pcs</label>
                  <input
                    type="number"
                    min="0"
                    value={transDefects}
                    onChange={e => setTransDefects(e.target.value)}
                    style={modalInputStyle}
                  />
                </div>
              </div>

              <div className="responsive-form-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.85rem' }}>
                <div>
                  <label style={modalLabelStyle}>Operator / Tailor Name</label>
                  <input
                    type="text"
                    placeholder="e.g. Ramesh Tailor / Operator"
                    value={transOperator}
                    onChange={e => setTransOperator(e.target.value)}
                    style={modalInputStyle}
                  />
                </div>

                <div>
                  <label style={modalLabelStyle}>Rack Location (If Stage 7)</label>
                  <input
                    type="text"
                    placeholder="e.g. Rack-B-04"
                    value={transRack}
                    onChange={e => setTransRack(e.target.value)}
                    style={modalInputStyle}
                  />
                </div>
              </div>

              <div>
                <label style={modalLabelStyle}>Your Name / User *</label>
                <input
                  type="text"
                  required
                  value={transUserName}
                  onChange={e => setTransUserName(e.target.value)}
                  style={modalInputStyle}
                />
              </div>

              <div>
                <label style={modalLabelStyle}>Handover Remarks / Notes</label>
                <textarea
                  rows={2}
                  placeholder="Additional observations, inspection notes..."
                  value={transRemarks}
                  onChange={e => setTransRemarks(e.target.value)}
                  style={{ ...modalInputStyle, resize: 'none' }}
                />
              </div>

              {/* Action Buttons */}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '0.5rem' }}>
                <button
                  type="button"
                  onClick={() => setTransitionCard(null)}
                  style={{ background: 'none', border: '1px solid var(--border-light)', color: 'var(--text-primary)', padding: '0.55rem 1rem', borderRadius: '6px', fontWeight: 600, cursor: 'pointer' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={advancing}
                  style={{ background: 'var(--primary)', border: 'none', color: '#fff', padding: '0.55rem 1.25rem', borderRadius: '6px', fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.4rem' }}
                >
                  {advancing ? 'Saving...' : 'Confirm Stage Move ➡️'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Stage History Timeline Drawer */}
      {historyCard && (
        <div style={{
          position: 'fixed',
          top: 0, left: 0, right: 0, bottom: 0,
          background: 'rgba(0, 0, 0, 0.75)',
          backdropFilter: 'blur(4px)',
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'center',
          zIndex: 1100,
          padding: '1rem'
        }}>
          <div style={{
            background: 'var(--bg-card, #1f2937)',
            border: '1px solid var(--border-light)',
            borderRadius: '12px',
            width: '100%',
            maxWidth: '600px',
            maxHeight: '85vh',
            boxShadow: 'var(--shadow-xl)',
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden'
          }}>
            <div style={{
              background: 'var(--bg-main, #111827)',
              padding: '1.25rem 1.5rem',
              borderBottom: '1px solid var(--border-light)',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center'
            }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 800, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <History size={20} color="var(--primary)" /> Stage Handover Audit Log
                </h3>
                <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                  Job Card #{historyCard.job_number} (Design: {historyCard.design_number || 'N/A'})
                </span>
              </div>
              <button
                onClick={() => setHistoryCard(null)}
                style={{ background: 'none', border: 'none', color: 'var(--text-muted)', fontSize: '1.2rem', cursor: 'pointer' }}
              >
                ✕
              </button>
            </div>

            <div style={{ padding: '1.25rem', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              {(!historyCard.stage_history || historyCard.stage_history.length === 0) ? (
                <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                  No stage transitions logged yet. Job card is at Stage 1: Fabric Order.
                </div>
              ) : (
                historyCard.stage_history.map((h, i) => (
                  <div key={i} style={{
                    background: 'var(--bg-main, #111827)',
                    border: '1px solid var(--border-light)',
                    borderRadius: '8px',
                    padding: '0.85rem 1rem',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.35rem'
                  }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontWeight: 800, color: '#34d399', fontSize: '0.88rem' }}>
                        Step {h.stage_number}: {h.stage_name}
                      </span>
                      <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                        {new Date(h.transitioned_at).toLocaleString('en-IN')}
                      </span>
                    </div>

                    <div style={{ fontSize: '0.8rem', color: 'var(--text-primary)' }}>
                      Moved from <b>{h.from_stage_name || 'Previous Stage'}</b> by <b>{h.transitioned_by || 'User'}</b>
                    </div>

                    <div style={{ display: 'flex', gap: '1rem', fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: '0.2rem' }}>
                      <span>👕 Passed: <b>{h.pcs_completed} pcs</b></span>
                      {h.defect_pcs > 0 && <span style={{ color: '#f87171' }}>⚠️ Defects: <b>{h.defect_pcs} pcs</b></span>}
                      {h.operator_name && <span>👤 Operator: <b>{h.operator_name}</b></span>}
                      {h.rack_number && <span>🗄️ Rack: <b>{h.rack_number}</b></span>}
                    </div>

                    {h.remarks && (
                      <div style={{ fontSize: '0.75rem', fontStyle: 'italic', color: 'var(--text-muted)', marginTop: '0.25rem' }}>
                        "{h.remarks}"
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>

            <div style={{ padding: '0.85rem 1.25rem', borderTop: '1px solid var(--border-light)', background: 'var(--bg-main, #111827)', textAlign: 'right' }}>
              <button
                onClick={() => setHistoryCard(null)}
                style={{ background: 'var(--primary)', border: 'none', color: '#fff', padding: '0.45rem 1rem', borderRadius: '6px', fontWeight: 700, cursor: 'pointer' }}
              >
                Close Log
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Form Modal */}
      {showForm && (
        <GarmentJobCardForm
          card={editingCard}
          onClose={() => setShowForm(false)}
          onSave={() => {
            setShowForm(false);
            fetchCards();
            fetchAnalytics();
          }}
        />
      )}

      {/* Printable Modal View */}
      {printCard && (
        <GarmentJobCardPrintView
          card={printCard}
          onClose={() => setPrintCard(null)}
        />
      )}
    </div>
  );
}

const kpiCardStyle = {
  background: 'var(--bg-card, #1f2937)',
  padding: '1rem',
  borderRadius: '10px',
  border: '1px solid var(--border-light)',
  display: 'flex',
  flexDirection: 'column',
  gap: '0.3rem'
};

const kpiLabelStyle = {
  fontSize: '0.72rem',
  fontWeight: 700,
  color: 'var(--text-muted)',
  textTransform: 'uppercase',
  letterSpacing: '0.03em'
};

const kpiValStyle = {
  fontSize: '1.35rem',
  fontWeight: 900,
  color: 'var(--text-primary)'
};

const filterInputStyle = {
  background: 'var(--bg-main, #111827)',
  border: '1px solid var(--border-light, #374151)',
  borderRadius: '6px',
  color: 'var(--text-primary)',
  padding: '0.4rem 0.6rem',
  fontSize: '0.8rem',
  outline: 'none'
};
