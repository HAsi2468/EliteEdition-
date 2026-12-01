import React, { useState, Suspense, lazy } from 'react';
import { Scissors, FileText } from 'lucide-react';

const GarmentJobCardDashboard = lazy(() => import('./GarmentJobCardDashboard'));
const StitchingChallanPanel = lazy(() => import('./StitchingChallanPanel'));

export default function StitchingHubPanel({ onNavigateToBilling, initialSubTab = 'jobcard' }) {
  const [subTab, setSubTab] = useState(initialSubTab);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <div className="glass-subtabs-bar" role="tablist" aria-label="Stitching Views">
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'jobcard'}
          onClick={() => setSubTab('jobcard')}
          className={`glass-subtab-btn ${subTab === 'jobcard' ? 'active' : ''}`}
          style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
        >
          <Scissors size={14} />
          <span>Jobcard</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'challan'}
          onClick={() => setSubTab('challan')}
          className={`glass-subtab-btn ${subTab === 'challan' ? 'active' : ''}`}
          style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
        >
          <FileText size={14} />
          <span>Challan</span>
        </button>
      </div>

      <Suspense fallback={<div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)' }}>Loading Stitching Module...</div>}>
        {subTab === 'jobcard' ? (
          <GarmentJobCardDashboard />
        ) : (
          <StitchingChallanPanel onNavigateToBilling={onNavigateToBilling} />
        )}
      </Suspense>
    </div>
  );
}
