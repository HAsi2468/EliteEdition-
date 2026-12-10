// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import GstCreditAnalysisPanel from '../components/GstCreditAnalysisPanel';

vi.mock('../components/DateRangePicker', () => ({
  default: ({ preset }) => <div data-testid="date-picker">{preset}</div>,
  getDatePresetRange: () => ({
    start: new Date(2026, 0, 1),
    end: new Date(2026, 11, 31, 23, 59, 59),
    labelText: 'FY 2026'
  })
}));
vi.mock('../components/Gstr1Table12Panel', () => ({ default: () => <div data-testid="table12-panel" /> }));
vi.mock('../components/GtaFreightRcmPanel', () => ({ default: () => <div data-testid="gta-panel" /> }));
vi.mock('../components/PartyAgeingDashboard', () => ({ default: () => <div data-testid="ageing-panel" /> }));
vi.mock('../components/NotificationToast', () => ({ triggerPushNotification: vi.fn() }));

afterEach(() => {
  cleanup();
});

describe('GstCreditAnalysisPanel (MVVM Integration)', () => {
  const sampleInvoices = [
    {
      _id: 'i1',
      invoiceNo: 'EDP/26-27/101',
      invoiceDate: '2026-12-05',
      customer: { name: 'Alpha Prints', gstin: '24AAACA1234A1Z5', state: 'Gujarat' },
      taxableAmount: 10000,
      totalTax: 500,
      grandTotal: 10500,
      enableTds: true,
      tdsAmount: 200,
      companyEntity: 'Elite Digital Prints'
    }
  ];

  const samplePurchases = [
    {
      _id: 'p1',
      purchaseNo: 'PUR/26-27/201',
      date: '2026-12-06',
      vendor: { name: 'Yarn Traders', gstin: '24AAACB1234A1Z9', state: 'Gujarat' },
      taxableAmount: 4000,
      totalTax: 200,
      grandTotal: 4200,
      tdsAmount: 4,
      companyEntity: 'Elite Digital Prints'
    }
  ];

  it('renders executive KPI summary and switches between Outward, Inward, and TDS MVVM views', () => {
    render(
      <GstCreditAnalysisPanel
        invoices={sampleInvoices}
        purchases={samplePurchases}
        companyEntity="Elite Digital Prints"
      />
    );

    expect(screen.getByText('GST Summary')).toBeTruthy();
    expect(screen.getByText('GST Calculation & Summary (GSTR-3B)')).toBeTruthy();
    // Net cash payable Row 6.1 fixed from undefined to ₹ 300.00
    expect(screen.getAllByText('₹ 300.00').length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole('tab', { name: /Sales Bills/i }));
    expect(screen.getByText('EDP/26-27/101')).toBeTruthy();

    fireEvent.click(screen.getByRole('tab', { name: /Purchase Bills/i }));
    expect(screen.getByText('PUR/26-27/201')).toBeTruthy();

    fireEvent.click(screen.getByRole('tab', { name: /TDS List/i }));
    expect(screen.getByText('TDS List (Tax Cut Details)')).toBeTruthy();
  });
});
