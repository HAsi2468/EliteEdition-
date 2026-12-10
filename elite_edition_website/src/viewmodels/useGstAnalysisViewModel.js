import { useState, useMemo, useEffect, useCallback } from 'react';
import { api } from '../services/api';
import { triggerPushNotification } from '../components/NotificationToast';
import { getDatePresetRange } from '../components/DateRangePicker';
import {
  GST_PAGE_SIZE,
  normalizeOutwardInvoices,
  normalizeInwardPurchases,
  filterOutwardInvoices,
  filterInwardPurchases,
  computeGstAggregates,
  buildTdsLedger,
  computeRateWiseBreakdown,
  buildGstExportSheets
} from '../models/gstAnalysis.model';

/**
 * MVVM ViewModel for GST Credit, GSTR-3B Set-Off & TDS Analysis.
 * Owns filter state, normalized projections, tax calculations, and export/print actions.
 */
export function useGstAnalysisViewModel({
  invoices = [],
  purchases = [],
  companyEntity = 'Elite Digital Prints'
}) {
  const [datePreset, setDatePreset] = useState('this_month');
  const [gstTablePage, setGstTablePage] = useState(1);
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [activeTab, setActiveTab] = useState('summary');
  const [searchQuery, setSearchQuery] = useState('');
  const [entityFilter, setEntityFilter] = useState(companyEntity || 'Elite Digital Prints');
  const [partyTypeFilter, setPartyTypeFilter] = useState('ALL');
  const [taxRateFilter, setTaxRateFilter] = useState('ALL');
  const [isExporting, setIsExporting] = useState(false);

  useEffect(() => {
    if (companyEntity) {
      setEntityFilter(companyEntity);
    }
  }, [companyEntity]);

  useEffect(() => {
    setGstTablePage(1);
  }, [activeTab, searchQuery, datePreset, customStart, customEnd, entityFilter, partyTypeFilter, taxRateFilter]);

  const dateRange = useMemo(
    () => getDatePresetRange(datePreset, customStart, customEnd),
    [datePreset, customStart, customEnd]
  );

  const parsedInvoices = useMemo(
    () => normalizeOutwardInvoices(invoices, companyEntity),
    [invoices, companyEntity]
  );

  const parsedPurchases = useMemo(
    () => normalizeInwardPurchases(purchases, companyEntity),
    [purchases, companyEntity]
  );

  const activeFilters = useMemo(
    () => ({ dateRange, entityFilter, partyTypeFilter, taxRateFilter, searchQuery }),
    [dateRange, entityFilter, partyTypeFilter, taxRateFilter, searchQuery]
  );

  const filteredInvoices = useMemo(
    () => filterOutwardInvoices(parsedInvoices, activeFilters),
    [parsedInvoices, activeFilters]
  );

  const filteredPurchases = useMemo(
    () => filterInwardPurchases(parsedPurchases, activeFilters),
    [parsedPurchases, activeFilters]
  );

  const aggregates = useMemo(
    () => computeGstAggregates(filteredInvoices, filteredPurchases),
    [filteredInvoices, filteredPurchases]
  );

  const tdsLedger = useMemo(
    () => buildTdsLedger(filteredInvoices, filteredPurchases),
    [filteredInvoices, filteredPurchases]
  );

  const rateWiseBreakdown = useMemo(
    () => computeRateWiseBreakdown(filteredInvoices, filteredPurchases),
    [filteredInvoices, filteredPurchases]
  );

  const handleDatePickerChange = useCallback(({ preset: p, dateStart, dateEnd }) => {
    setDatePreset(p);
    if (p === 'custom' && dateStart && dateEnd) {
      setCustomStart(dateStart);
      setCustomEnd(dateEnd);
    }
  }, []);

  const handleCustomDateChange = useCallback((s, e) => {
    setCustomStart(s);
    setCustomEnd(e);
  }, []);

  const exportExcel = useCallback(async (mode = 'comprehensive') => {
    try {
      setIsExporting(true);
      const XLSX = await import('xlsx');
      const {
        summaryRows,
        outwardRows,
        table12Rows,
        inwardRows,
        tdsRows,
        fileName
      } = buildGstExportSheets({
        mode,
        companyEntity,
        dateRange,
        aggregates,
        filteredInvoices,
        filteredPurchases,
        tdsLedger
      });

      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(summaryRows), 'GST_Executive_Summary');

      if (outwardRows) {
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(outwardRows), 'GSTR1_Outward_Sales');
      }
      if (table12Rows && table12Rows.length > 0) {
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(table12Rows), 'GSTR1_Table12_HSN');
      }
      if (inwardRows) {
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(inwardRows), 'GSTR2B_Inward_ITC');
      }
      if (tdsRows) {
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(tdsRows), 'TDS_Tax_Credit_Ledger');
      }

      XLSX.writeFile(wb, fileName);
    } catch (err) {
      console.error('Failed to export GST spreadsheet:', err);
      triggerPushNotification('Export Failed', 'Could not export spreadsheet. Please check browser permissions.', 'error');
    } finally {
      setIsExporting(false);
    }
  }, [companyEntity, dateRange, aggregates, filteredInvoices, filteredPurchases, tdsLedger]);

  const exportGstr1Json = useCallback(async () => {
    try {
      const qs = new URLSearchParams({ companyEntity: companyEntity || 'ALL' }).toString();
      await api.downloadAuthenticatedFile(`/gst/export-gstr1-json?${qs}`, `GSTR1_${companyEntity || 'ALL'}.json`);
      triggerPushNotification('GSTR-1 JSON Exported', 'GST Portal JSON downloaded successfully', 'success');
    } catch (e) {
      triggerPushNotification('Export Failed', e.message || 'GSTR-1 JSON export failed', 'error');
    }
  }, [companyEntity]);

  const exportTallyXml = useCallback(async () => {
    try {
      const qs = new URLSearchParams({ companyEntity: companyEntity || 'ALL' }).toString();
      await api.downloadAuthenticatedFile(`/gst/export-tally-xml?${qs}`, `TallyPrime_Vouchers_${companyEntity || 'ALL'}.xml`);
      triggerPushNotification('Tally XML Exported', 'Tally Prime XML vouchers downloaded', 'success');
    } catch (e) {
      triggerPushNotification('Export Failed', e.message || 'Tally XML export failed', 'error');
    }
  }, [companyEntity]);

  const printReport = useCallback(() => {
    window.print();
  }, []);

  return {
    state: {
      datePreset,
      customStart,
      customEnd,
      activeTab,
      searchQuery,
      entityFilter,
      partyTypeFilter,
      taxRateFilter,
      gstTablePage,
      pageSize: GST_PAGE_SIZE,
      isExporting
    },
    computed: {
      dateRange,
      parsedInvoicesCount: parsedInvoices.length,
      parsedPurchasesCount: parsedPurchases.length,
      filteredInvoices,
      filteredPurchases,
      aggregates,
      tdsLedger,
      rateWiseBreakdown
    },
    actions: {
      handleDatePickerChange,
      handleCustomDateChange,
      setActiveTab,
      setSearchQuery,
      setPartyTypeFilter,
      setTaxRateFilter,
      setGstTablePage,
      exportExcel,
      exportGstr1Json,
      exportTallyXml,
      printReport
    }
  };
}
