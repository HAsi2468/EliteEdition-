import { request, authFetch, getBaseUrl } from '../client';
import { downloadOrPreviewPdf } from '../../utils/pdfDownloadService';

async function notifyReportEvent(title, message, type) {
  try {
    const mod = await import('../../components/NotificationToast');
    mod.triggerPushNotification?.(title, message, type);
  } catch (_) {
    // Non-blocking notification fallback
  }
}

export const reportsApi = {
  // Reports & Background Job Handling
  async handleAsyncOrDirectDownload(response, fileName, options = {}) {
    if (!response.ok) {
      let errMsg = 'Failed to generate report PDF';
      try {
        const errJson = await response.json();
        errMsg = errJson.message || errJson.error || errMsg;
      } catch (_) { }
      const err = new Error(errMsg);
      err.status = response.status;
      err.response = { status: response.status, data: { message: errMsg } };
      throw err;
    }

    // If server offloaded large report (> 5,000 rows) to async background job
    if (response.status === 202) {
      let jobData = {};
      try {
        jobData = await response.json();
      } catch (_) { }
      const jobId = jobData.jobId;

      notifyReportEvent(
        'Generating Background Report',
        'Dataset exceeds 5,000 rows. Processing out-of-band to keep browser fast. It will download automatically once ready.',
        'info'
      );

      const baseUrl = getBaseUrl();
      const pollInterval = 1500;
      const maxAttempts = 120; // 3 minutes maximum polling
      let attempts = 0;

      while (attempts < maxAttempts) {
        await new Promise(r => setTimeout(r, pollInterval));
        attempts++;

        try {
          const checkRes = await authFetch(`${baseUrl}/jobs/${jobId}`);
          if (!checkRes.ok) continue;
          const jobStatus = await checkRes.json();

          if (jobStatus.status === 'completed') {
            const downloadRes = await authFetch(`${baseUrl}/jobs/${jobId}/download`);
            if (!downloadRes.ok) throw new Error('Failed to retrieve completed report file');
            const blob = await downloadRes.blob();
            downloadOrPreviewPdf(blob, fileName, options);
            notifyReportEvent('Report Ready', `${fileName} has finished downloading.`, 'success');
            return;
          } else if (jobStatus.status === 'failed') {
            notifyReportEvent('Report Failed', jobStatus.error || 'Failed to generate report', 'error');
            throw new Error(jobStatus.error || 'Background report generation failed');
          }
        } catch (pollErr) {
          if (attempts >= maxAttempts) throw pollErr;
        }
      }
      throw new Error('Report generation timed out. Please try again.');
    }

    const blob = await response.blob();
    downloadOrPreviewPdf(blob, fileName, options);
  },

  async downloadReport(reportPath, fileName) {
    const baseUrl = getBaseUrl();
    const response = await authFetch(`${baseUrl}/${reportPath}`);
    await this.handleAsyncOrDirectDownload(response, fileName);
  },

  async downloadInventoryReport(reportPath, dateStart, dateEnd, fileName) {
    const baseUrl = getBaseUrl();
    const query = new URLSearchParams();
    if (dateStart) query.append('dateStart', dateStart);
    if (dateEnd) query.append('dateEnd', dateEnd);
    const queryString = query.toString() ? `?${query.toString()}` : '';

    const response = await authFetch(`${baseUrl}/inventory/report/${reportPath}${queryString}`);
    await this.handleAsyncOrDirectDownload(response, fileName);
  },

  async downloadSalesReport(dateStart, dateEnd, searchCode, fileName) {
    const baseUrl = getBaseUrl();
    const query = new URLSearchParams({ dateStart, dateEnd });
    if (searchCode) query.append('searchCode', searchCode);

    const response = await authFetch(`${baseUrl}/salesList/report/pdf?${query.toString()}`);
    await this.handleAsyncOrDirectDownload(response, fileName);
  },

  async downloadBrandReport(dateStart, dateEnd, searchCode, fileName) {
    const baseUrl = getBaseUrl();
    const query = new URLSearchParams({ type: 'brand', dateStart, dateEnd });
    if (searchCode) query.append('searchCode', searchCode);

    const response = await authFetch(`${baseUrl}/salesList/report/pdf?${query.toString()}`);
    await this.handleAsyncOrDirectDownload(response, fileName);
  },

  async downloadBrandReportHourWise(dateStart, dateEnd, searchCode, fileName) {
    const baseUrl = getBaseUrl();
    const query = new URLSearchParams({ type: 'brand-hourly', dateStart, dateEnd });
    if (searchCode) query.append('searchCode', searchCode);

    const response = await authFetch(`${baseUrl}/salesList/report/pdf?${query.toString()}`);
    await this.handleAsyncOrDirectDownload(response, fileName);
  },

  async downloadReturnsBrandReport(dateStart, dateEnd, subType, fileName) {
    const baseUrl = getBaseUrl();
    const query = new URLSearchParams({ type: 'returns-analysis', subType, dateStart, dateEnd });

    const response = await authFetch(`${baseUrl}/salesList/report/pdf?${query.toString()}`);
    await this.handleAsyncOrDirectDownload(response, fileName);
  },

  async downloadSalesReturnsRatioReport(dateStart, dateEnd, fileName) {
    const baseUrl = getBaseUrl();
    const query = new URLSearchParams({ type: 'sales-returns-ratio', dateStart, dateEnd });

    const response = await authFetch(`${baseUrl}/salesList/report/pdf?${query.toString()}`);
    await this.handleAsyncOrDirectDownload(response, fileName);
  },

  // Raw Report Data
  async getStockValueReportData() {
    return request('/inventory/report/stock-value-data');
  },

  async getStockInwardReportData(dateStart, dateEnd, facility = '') {
    const params = new URLSearchParams();
    if (dateStart) params.append('dateStart', dateStart);
    if (dateEnd) params.append('dateEnd', dateEnd);
    if (facility && facility !== 'All') params.append('facility', facility);
    return request(`/inventory/report/stock-inward-data?${params.toString()}`);
  },

  async getStockOutwardReportData(dateStart, dateEnd, facility = '') {
    const params = new URLSearchParams();
    if (dateStart) params.append('dateStart', dateStart);
    if (dateEnd) params.append('dateEnd', dateEnd);
    if (facility && facility !== 'All') params.append('facility', facility);
    return request(`/inventory/report/stock-outward-data?${params.toString()}`);
  },

  async getSalesReportData(dateStart, dateEnd, searchCode = '') {
    const query = new URLSearchParams({ dateStart, dateEnd });
    if (searchCode) query.append('searchCode', searchCode);
    return request(`/products/report?${query.toString()}`);
  },

  async getElitePrintReports(dateStart, dateEnd) {
    let url = '/department-reports/elite-print?';
    if (dateStart) url += `dateStart=${dateStart}&`;
    if (dateEnd) url += `dateEnd=${dateEnd}&`;
    return request(url);
  },

  async getSalesReturnsRatioReport(dateStart, dateEnd) {
    const query = new URLSearchParams();
    if (dateStart) query.append('dateStart', dateStart);
    if (dateEnd) query.append('dateEnd', dateEnd);
    return request(`/analytics/sales-returns-ratio?${query.toString()}`);
  },

  async downloadElitePrintReport(dateStart, dateEnd, fileName) {
    const baseUrl = getBaseUrl();
    const query = new URLSearchParams();
    if (dateStart) query.append('dateStart', dateStart);
    if (dateEnd) query.append('dateEnd', dateEnd);
    const queryString = query.toString() ? `?${query.toString()}` : '';

    const response = await authFetch(`${baseUrl}/department-reports/elite-print/pdf${queryString}`);
    await this.handleAsyncOrDirectDownload(response, fileName, { title: 'Elite Print Report' });
  },

  async getBrandReportData(dateStart, dateEnd, searchCode = '') {
    const query = new URLSearchParams({ dateStart, dateEnd });
    if (searchCode) query.append('searchCode', searchCode);
    return request(`/products/brandReport?${query.toString()}`);
  },

  async getBrandReportHourWiseData(dateStart, dateEnd, searchCode = '') {
    const query = new URLSearchParams({ dateStart, dateEnd });
    if (searchCode) query.append('searchCode', searchCode);
    return request(`/products/brandReportHourWise?${query.toString()}`);
  },

  // ─── Department Expense Module ──────────────────────────────────────────────
  async getExpenses(params = {}) {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => { if (v !== undefined && v !== null && v !== '') query.append(k, v); });
    const qs = query.toString() ? `?${query.toString()}` : '';
    return request(`/expenses${qs}`);
  },

  async getExpenseAnalytics(params = {}) {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => { if (v !== undefined && v !== null && v !== '') query.append(k, v); });
    const qs = query.toString() ? `?${query.toString()}` : '';
    return request(`/expenses/analytics${qs}`);
  },

  async getLedgerSummary(params = {}) {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => { if (v !== undefined && v !== null && v !== '') query.append(k, v); });
    const qs = query.toString() ? `?${query.toString()}` : '';
    return request(`/expenses/ledger-summary${qs}`);
  },

  async getLedgerSettings(params = {}) {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => { if (v !== undefined && v !== null && v !== '') query.append(k, v); });
    const qs = query.toString() ? `?${query.toString()}` : '';
    return request(`/expenses/ledger-settings${qs}`);
  },

  async saveLedgerSettings(payload) {
    return request('/expenses/ledger-settings', { method: 'POST', body: JSON.stringify(payload) });
  },

  async getNextExpenseVoucherNo(companyEntity) {
    const qs = companyEntity ? `?companyEntity=${encodeURIComponent(companyEntity)}` : '';
    return request(`/expenses/next-number${qs}`);
  },

  async createExpense(payload) {
    return request('/expenses', { method: 'POST', body: JSON.stringify(payload) });
  },

  async updateExpense(id, payload) {
    return request(`/expenses/${id}`, { method: 'PUT', body: JSON.stringify(payload) });
  },

  async deleteExpense(id) {
    return request(`/expenses/${id}`, { method: 'DELETE' });
  },

  // ─── Statutory GST Compliance & Freight GTA RCM ─────────────────────────────
  async getGstTable12(params = {}) {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => { if (v !== undefined && v !== null && v !== '') query.append(k, v); });
    const qs = query.toString() ? `?${query.toString()}` : '';
    return request(`/gst/table12${qs}`);
  },

  async getFreightRcm(params = {}) {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => { if (v !== undefined && v !== null && v !== '') query.append(k, v); });
    const qs = query.toString() ? `?${query.toString()}` : '';
    return request(`/gst/freight-rcm${qs}`);
  },

  async createFreightBill(payload) {
    return request('/gst/freight-rcm', { method: 'POST', body: JSON.stringify(payload) });
  },

  async updateFreightBill(id, payload) {
    return request(`/gst/freight-rcm/${id}`, { method: 'PUT', body: JSON.stringify(payload) });
  },

  async deleteFreightBill(id) {
    return request(`/gst/freight-rcm/${id}`, { method: 'DELETE' });
  },

  async generateSelfInvoices(payload = {}) {
    return request('/gst/freight-rcm/generate-self-invoices', { method: 'POST', body: JSON.stringify(payload) });
  },

  getGstTable12ExcelUrl(params = {}) {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => { if (v !== undefined && v !== null && v !== '') query.append(k, v); });
    const qs = query.toString() ? `?${query.toString()}` : '';
    return `${getBaseUrl()}/gst/table12/export-excel${qs}`;
  },

  getFreightRcmExcelUrl(params = {}) {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => { if (v !== undefined && v !== null && v !== '') query.append(k, v); });
    const qs = query.toString() ? `?${query.toString()}` : '';
    return `${getBaseUrl()}/gst/freight-rcm/export-excel${qs}`;
  },

  // ─── Monthly Costing & P&L Module ───────────────────────────────────────────
  async getMonthlyCostingReport(params = {}) {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => { if (v !== undefined && v !== null && v !== '') query.append(k, v); });
    const qs = query.toString() ? `?${query.toString()}` : '';
    return request(`/costing/monthly-report${qs}`);
  },

  async saveMonthlyCostingOverheads(payload) {
    return request('/costing/monthly-overheads', { method: 'POST', body: JSON.stringify(payload) });
  },

  // ─── Elite Digital Prints Master Operations Dashboard ────────────────────────
  async getDigitalPrintDashboard(params = {}) {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => { if (v !== undefined && v !== null && v !== '') query.append(k, v); });
    const qs = query.toString() ? `?${query.toString()}` : '';
    return request(`/digital-print/dashboard${qs}`);
  },

  // ─── EDP Live Machine Queue & Shift Checklist ──────────────────────────────
  async getPrintMachineBoard() {
    return request('/digital-print/machine-board');
  },

  async updatePrintMachineStatus(machineName, payload) {
    return request(`/digital-print/machines/${encodeURIComponent(machineName)}/status`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  async reorderPrintMachineQueue(updates) {
    return request('/digital-print/queue/reorder', {
      method: 'PATCH',
      body: JSON.stringify({ updates }),
    });
  },

  async getPrintShiftChecklists(params = {}) {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => { if (v !== undefined && v !== null && v !== '') query.append(k, v); });
    const qs = query.toString() ? `?${query.toString()}` : '';
    return request(`/digital-print/shift-checklists${qs}`);
  },

  async savePrintShiftChecklist(payload) {
    return request('/digital-print/shift-checklists', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  // ─── Analytics ──────────────────────────────────────────────────────────────
  async getVariantAnalytics(params = {}) {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => { if (v) query.append(k, v); });
    const qs = query.toString() ? `?${query.toString()}` : '';
    return request(`/analytics/variant${qs}`);
  },

  async getDemographicsAnalytics(params = {}) {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => { if (v) query.append(k, v); });
    const qs = query.toString() ? `?${query.toString()}` : '';
    return request(`/analytics/demographics${qs}`);
  },

  async getTimeHeatmapData(params = {}) {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => { if (v) query.append(k, v); });
    const qs = query.toString() ? `?${query.toString()}` : '';
    return request(`/analytics/heatmap${qs}`);
  },

  async getDeadStockReport(params = {}) {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => { if (v) query.append(k, v); });
    const qs = query.toString() ? `?${query.toString()}` : '';
    return request(`/analytics/dead-stock${qs}`);
  },

  async getLostRevenueEstimate(params = {}) {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => { if (v) query.append(k, v); });
    const qs = query.toString() ? `?${query.toString()}` : '';
    return request(`/analytics/lost-revenue${qs}`);
  },

  async getReturnsBrandReport(params = {}) {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => { if (v) query.append(k, v); });
    const qs = query.toString() ? `?${query.toString()}` : '';
    return request(`/analytics/returns-brand${qs}`);
  },

};
