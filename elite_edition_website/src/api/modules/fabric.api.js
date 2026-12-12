import { request, authFetch, getBaseUrl } from '../client';
import { downloadOrPreviewPdf } from '../../utils/pdfDownloadService';

export const fabricApi = {
  // Fabric Inventory
  async getFabricTransactions(params = {}) {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => { if (v) query.append(k, v); });
    const qs = query.toString() ? `?${query.toString()}` : '';
    return request(`/fabric/transactions${qs}`);
  },

  async getFabricStock(params = {}) {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => { if (v) query.append(k, v); });
    const qs = query.toString() ? `?${query.toString()}` : '';
    return request(`/fabric/stock${qs}`);
  },

  async createFabricInward(payload) {
    return request('/fabric/inward', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  async createFabricOutward(payload) {
    return request('/fabric/outward', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  async getFabricLotStock(params = {}) {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => { if (v) query.append(k, v); });
    const qs = query.toString() ? `?${query.toString()}` : '';
    return request(`/fabric/lot-stock${qs}`);
  },

  // White Fabric QA Inspection Logs
  async getWhiteFabricLogs(params = {}) {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => { if (v) query.append(k, v); });
    const qs = query.toString() ? `?${query.toString()}` : '';
    return request(`/fabric/white-qa-logs${qs}`);
  },

  async createWhiteFabricLog(data, options = {}) {
    const rawKey = options.idempotencyKey || `WFQA-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
    return request('/fabric/white-qa-logs', {
      method: 'POST',
      body: JSON.stringify(data),
      headers: {
        'Idempotency-Key': rawKey,
        ...(options.headers || {})
      }
    });
  },

  async deleteWhiteFabricLog(id) {
    return request(`/fabric/white-qa-logs/${id}`, {
      method: 'DELETE'
    });
  },

  async getFabricStockByPanna(params = {}) {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => { if (v) query.append(k, v); });
    const qs = query.toString() ? `?${query.toString()}` : '';
    return request(`/fabric/stock-panna${qs}`);
  },

  async downloadFabricLotWisePdf(dateStart = '', dateEnd = '', fileName = 'Fabric_LotWise_Stock_Report.pdf') {
    const baseUrl = getBaseUrl();
    const query = new URLSearchParams();
    if (dateStart) query.append('dateStart', dateStart);
    if (dateEnd) query.append('dateEnd', dateEnd);
    const qs = query.toString() ? `?${query.toString()}` : '';
    const response = await authFetch(`${baseUrl}/fabric/report/lotwise-pdf${qs}`);
    if (!response.ok) throw new Error('Failed to generate lot-wise fabric PDF');
    const blob = await response.blob();
    downloadOrPreviewPdf(blob, fileName, { title: 'Fabric Lot-Wise Stock Report' });
  },

  async downloadSingleLotPdf(lotNo, fileName) {
    const baseUrl = getBaseUrl();
    const safeLotNo = encodeURIComponent(String(lotNo || '').trim());
    const response = await authFetch(`${baseUrl}/fabric/report/lot-statement-pdf/${safeLotNo}`);
    if (!response.ok) throw new Error('Failed to generate lot statement PDF');
    const blob = await response.blob();
    downloadOrPreviewPdf(blob, fileName || `Fabric_Lot_${lotNo}_Statement.pdf`, { title: `Fabric Lot ${lotNo} Statement` });
  },

  async getFabricRequirement(params = {}) {
    const qs = new URLSearchParams(params).toString();
    return request(`/fabric/requirement${qs ? `?${qs}` : ''}`);
  },

  async deleteFabricTransaction(id) {
    return request(`/fabric/${id}`, { method: 'DELETE' });
  },

  async updateFabricTransaction(id, payload) {
    return request(`/fabric/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload)
    });
  },

  async downloadFabricLedgerPdf(params = {}) {
    const baseUrl = getBaseUrl();
    const query = new URLSearchParams();
    if (params.dateStart) query.append('dateStart', params.dateStart);
    if (params.dateEnd) query.append('dateEnd', params.dateEnd);
    if (params.fabricQuality && params.fabricQuality !== 'All') query.append('fabricQuality', params.fabricQuality);
    const qs = query.toString() ? `?${query.toString()}` : '';

    const response = await authFetch(`${baseUrl}/fabric/report/pdf${qs}`);
    if (!response.ok) {
      let errText = 'Failed to generate Fabric Ledger PDF';
      try {
        const errJson = await response.json();
        if (errJson && (errJson.message || errJson.error)) errText = errJson.message || errJson.error;
      } catch (e) { }
      throw new Error(errText);
    }
    const blob = await response.blob();
    downloadOrPreviewPdf(blob, `fabric-ledger${params.dateStart ? '-' + params.dateStart : ''}.pdf`, { title: 'Fabric Ledger' });
  },

  // Raw Materials Inventory
  async getRawMaterialTransactions(params = {}) {
    const query = new URLSearchParams(params).toString();
    return request(`/raw-materials/transactions${query ? `?${query}` : ''}`);
  },

  async getRawMaterialStock(params = {}) {
    const query = new URLSearchParams(params).toString();
    return request(`/raw-materials/stock${query ? `?${query}` : ''}`);
  },

  async createRawMaterialInward(payload) {
    return request('/raw-materials/inward', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async createRawMaterialOutward(payload) {
    return request('/raw-materials/outward', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async deleteRawMaterialTransaction(id) {
    return request(`/raw-materials/${id}`, { method: 'DELETE' });
  },

  async deleteRawMaterial(materialName, companyEntity) {
    const qs = new URLSearchParams({ materialName, companyEntity: companyEntity || '' }).toString();
    return request(`/raw-materials/material?${qs}`, { method: 'DELETE' });
  },

  async updateRawMaterialTransaction(id, payload) {
    return request(`/raw-materials/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload)
    });
  },

  async getSisterTransfers(params = {}) {
    const query = new URLSearchParams(params).toString();
    return request(`/raw-materials/sister-transfers${query ? `?${query}` : ''}`);
  },

  async verifySisterTransfer(id, payload) {
    return request(`/raw-materials/sister-transfers/${id}/verify`, {
      method: 'PUT',
      body: JSON.stringify(payload)
    });
  },

  async downloadRawMaterialLedgerPdf(params = {}) {
    const baseUrl = getBaseUrl();
    const query = new URLSearchParams();
    if (params.dateStart) query.append('dateStart', params.dateStart);
    if (params.dateEnd) query.append('dateEnd', params.dateEnd);
    if (params.materialName && params.materialName !== 'All') query.append('materialName', params.materialName);
    if (params.type && params.type !== 'All') query.append('type', params.type);
    if (params.search) query.append('search', params.search);
    if (params.companyEntity) query.append('companyEntity', params.companyEntity);
    const qs = query.toString() ? `?${query.toString()}` : '';

    const response = await authFetch(`${baseUrl}/raw-materials/report/pdf${qs}`);
    if (!response.ok) {
      let errText = 'Failed to generate Raw Materials Ledger PDF';
      try {
        const errJson = await response.json();
        if (errJson && (errJson.message || errJson.error)) errText = errJson.message || errJson.error;
      } catch (e) { }
      throw new Error(errText);
    }
    const blob = await response.blob();
    const typeTag = params.type && params.type !== 'All' ? `-${params.type.toLowerCase()}` : '';
    const fileName = `raw-materials${typeTag}-ledger${params.dateStart ? '-' + params.dateStart : ''}.pdf`;
    downloadOrPreviewPdf(blob, fileName, { title: 'Raw Materials Ledger' });
  },

  async importRawMaterialStock(rows) {
    return request('/raw-materials/import-stock', {
      method: 'POST',
      body: JSON.stringify(rows),
    });
  },

  async importFabricStock(rows) {
    return request('/fabric/import-stock', {
      method: 'POST',
      body: JSON.stringify(rows),
    });
  },

  async getFabricInwardReportData(dateStart, dateEnd) {
    const q = new URLSearchParams();
    if (dateStart) q.append('dateStart', dateStart);
    if (dateEnd) q.append('dateEnd', dateEnd);
    const qs = q.toString() ? `?${q.toString()}` : '';
    return request(`/fabric/report/inward-data${qs}`);
  },

  async getFabricOutwardReportData(dateStart, dateEnd) {
    const q = new URLSearchParams();
    if (dateStart) q.append('dateStart', dateStart);
    if (dateEnd) q.append('dateEnd', dateEnd);
    const qs = q.toString() ? `?${q.toString()}` : '';
    return request(`/fabric/report/outward-data${qs}`);
  },

  async getFabricLotWiseReportData(dateStart, dateEnd) {
    const q = new URLSearchParams();
    if (dateStart) q.append('dateStart', dateStart);
    if (dateEnd) q.append('dateEnd', dateEnd);
    const qs = q.toString() ? `?${q.toString()}` : '';
    return request(`/fabric/report/lotwise-data${qs}`);
  },

  async downloadFabricInwardReportPdf(dateStart, dateEnd, fileName) {
    const baseUrl = getBaseUrl();
    const query = new URLSearchParams();
    if (dateStart) query.append('dateStart', dateStart);
    if (dateEnd) query.append('dateEnd', dateEnd);
    const qs = query.toString() ? `?${query.toString()}` : '';
    const response = await authFetch(`${baseUrl}/fabric/report/inward-pdf${qs}`);
    if (!response.ok) throw new Error('Failed to generate Fabric Inward PDF');
    const blob = await response.blob();
    downloadOrPreviewPdf(blob, fileName, { title: 'Fabric Inward Report' });
  },

  async downloadFabricOutwardReportPdf(dateStart, dateEnd, fileName) {
    const baseUrl = getBaseUrl();
    const query = new URLSearchParams();
    if (dateStart) query.append('dateStart', dateStart);
    if (dateEnd) query.append('dateEnd', dateEnd);
    const qs = query.toString() ? `?${query.toString()}` : '';
    const response = await authFetch(`${baseUrl}/fabric/report/outward-pdf${qs}`);
    if (!response.ok) throw new Error('Failed to generate Fabric Outward PDF');
    const blob = await response.blob();
    downloadOrPreviewPdf(blob, fileName, { title: 'Fabric Outward Report' });
  },

  async downloadFabricLotWiseReportPdf(dateStart, dateEnd, fileName) {
    const baseUrl = getBaseUrl();
    const query = new URLSearchParams();
    if (dateStart) query.append('dateStart', dateStart);
    if (dateEnd) query.append('dateEnd', dateEnd);
    const qs = query.toString() ? `?${query.toString()}` : '';
    const response = await authFetch(`${baseUrl}/fabric/report/lotwise-pdf${qs}`);
    if (!response.ok) throw new Error('Failed to generate Lot-Wise Fabric PDF');
    const blob = await response.blob();
    downloadOrPreviewPdf(blob, fileName, { title: 'Fabric Lot-Wise Report' });
  },

  async downloadFabricCombinedReportPdf(dateStart, dateEnd, reportsArray, fileName, filters = {}, options = {}) {
    const baseUrl = getBaseUrl();
    const query = new URLSearchParams();
    if (dateStart) query.append('dateStart', dateStart);
    if (dateEnd) query.append('dateEnd', dateEnd);
    if (reportsArray && reportsArray.length > 0) query.append('reports', reportsArray.join(','));
    if (filters.machineName) query.append('machineName', filters.machineName);
    if (filters.shift) query.append('shift', filters.shift);
    if (filters.operatorName || filters.operator) query.append('operator', filters.operatorName || filters.operator);
    if (filters.pass) query.append('pass', filters.pass);
    if (filters.startTime) query.append('startTime', filters.startTime);
    if (filters.stopTime) query.append('stopTime', filters.stopTime);

    const qs = query.toString() ? `?${query.toString()}` : '';
    const response = await authFetch(`${baseUrl}/fabric/report/combined-pdf${qs}`);
    if (!response.ok) {
      let errText = 'Failed to generate Combined Multi-Report PDF';
      try {
        const errJson = await response.json();
        if (errJson && (errJson.message || errJson.error)) errText = errJson.message || errJson.error;
      } catch (e) { }
      throw new Error(errText);
    }
    const blob = await response.blob();
    downloadOrPreviewPdf(blob, fileName || 'Elite_Digital_Prints_Combined_Report.pdf', { title: 'Digital Prints Combined Report', ...options });
  },

  // ── Fabric Challan ─────────────────────────────────────────────────────
  async getFabricChallans(params = {}) {
    const q = new URLSearchParams();
    if (params.dateStart) q.append('dateStart', params.dateStart);
    if (params.dateEnd) q.append('dateEnd', params.dateEnd);
    if (params.search) q.append('search', params.search);
    if (params.status && params.status !== 'All') q.append('status', params.status);
    const qs = q.toString() ? `?${q.toString()}` : '';
    return request(`/fabric-challan${qs}`);
  },

  async createFabricChallan(data) {
    return request('/fabric-challan', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  async updateFabricChallan(id, data) {
    return request(`/fabric-challan/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  },

  async deleteFabricChallan(id) {
    return request(`/fabric-challan/${id}`, { method: 'DELETE' });
  },

  async downloadFabricChallanPdf(id, challanNo) {
    if (!id) throw new Error('Invalid challan ID');
    const baseUrl = getBaseUrl();
    const response = await authFetch(`${baseUrl}/fabric-challan/${id}/pdf`);
    if (!response.ok) {
      let errMsg = 'Failed to generate challan PDF';
      try {
        const text = await response.text();
        if (text) {
          try {
            const j = JSON.parse(text);
            errMsg = j.message || j.error || errMsg;
          } catch (_) {
            if (text.length < 200) errMsg = text;
          }
        }
      } catch (_) { }
      if (response.status === 401) {
        errMsg = 'Session expired. Please refresh your browser or sign in again.';
      }
      throw new Error(errMsg);
    }
    const blob = await response.blob();
    downloadOrPreviewPdf(blob, `Challan_${challanNo || 'preview'}.pdf`, { title: `Fabric Challan #${challanNo || id}` });
  },

  async downloadBulkFabricChallanPdf(ids = [], fileName = 'Combined_Fabric_Challans.pdf') {
    if (!ids || ids.length === 0) return;
    const baseUrl = getBaseUrl();
    const response = await authFetch(`${baseUrl}/fabric-challan/bulk-pdf?ids=${ids.join(',')}`);
    if (!response.ok) {
      let errMsg = 'Failed to generate combined Fabric Challans PDF';
      try {
        const text = await response.text();
        if (text) {
          try {
            const j = JSON.parse(text);
            errMsg = j.message || j.error || errMsg;
          } catch (_) {
            if (text.length < 200) errMsg = text;
          }
        }
      } catch (_) { }
      throw new Error(errMsg);
    }
    const blob = await response.blob();
    downloadOrPreviewPdf(blob, fileName, { title: 'Combined Fabric Challans' });
  },

  async downloadChallanReportPdf(dateStart, dateEnd, search, fileName) {
    const baseUrl = getBaseUrl();
    const query = new URLSearchParams();
    if (dateStart) query.append('dateStart', dateStart);
    if (dateEnd) query.append('dateEnd', dateEnd);
    if (search) query.append('search', search);
    const qs = query.toString() ? `?${query.toString()}` : '';
    const response = await authFetch(`${baseUrl}/fabric-challan/report/pdf${qs}`);
    if (!response.ok) throw new Error('Failed to generate Fabric Challan report PDF');
    const blob = await response.blob();
    downloadOrPreviewPdf(blob, fileName, { title: 'Fabric Challan Report' });
  },

  async getNextChallanNo() {
    return request('/fabric-challan/next-no');
  },

  async getFabricLotInfo(lotNo) {
    return request(`/fabric-challan/lot-info/${lotNo}`);
  },

  async reconcileFabricChallans() {
    return request('/fabric-challan/reconcile-outward', { method: 'POST' });
  },

  // ── Stitching Challan (PCH-1) ──────────────────────────────────────────────
  async getStitchingChallans(params = {}) {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => { if (v !== undefined && v !== null && v !== '') query.append(k, v); });
    const qs = query.toString() ? `?${query.toString()}` : '';
    return request(`/stitching-challan${qs}`);
  },

  async createStitchingChallan(data) {
    return request('/stitching-challan', { method: 'POST', body: JSON.stringify(data) });
  },

  async updateStitchingChallan(id, data) {
    return request(`/stitching-challan/${id}`, { method: 'PUT', body: JSON.stringify(data) });
  },

  async deleteStitchingChallan(id) {
    return request(`/stitching-challan/${id}`, { method: 'DELETE' });
  },

  async getNextStitchingChallanNo() {
    return request('/stitching-challan/next-no');
  },

  async downloadStitchingChallanPdf(id, challanNo) {
    const baseUrl = getBaseUrl();
    const response = await authFetch(`${baseUrl}/stitching-challan/${id}/pdf`);
    if (!response.ok) throw new Error('Failed to generate Stitching Challan PDF');
    const blob = await response.blob();
    downloadOrPreviewPdf(blob, `Stitching_Challan_${challanNo || 'PCH'}.pdf`, { title: `Stitching Challan #${challanNo || 'PCH'}` });
  },

  async downloadBulkStitchingChallanPdf(ids = [], fileName = 'Combined_Stitching_Challans.pdf') {
    if (!ids || ids.length === 0) return;
    const baseUrl = getBaseUrl();
    const response = await authFetch(`${baseUrl}/stitching-challan/bulk-pdf?ids=${ids.join(',')}`);
    if (!response.ok) throw new Error('Failed to generate combined Stitching Challans PDF');
    const blob = await response.blob();
    downloadOrPreviewPdf(blob, fileName, { title: 'Combined Stitching Challans' });
  },

  // ── Stock Adjustment (SA) ──────────────────────────────────────────────
  async getStockAdjustments() {
    return request('/fabric/stock-adjustment');
  },

  async createStockAdjustment(data) {
    return request('/fabric/stock-adjustment', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  async updateStockAdjustment(id, data) {
    return request(`/fabric/stock-adjustment/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  },

  async deleteStockAdjustment(id) {
    return request(`/fabric/stock-adjustment/${id}`, { method: 'DELETE' });
  },

  async downloadStockAdjustmentPdf(id, saNo) {
    const baseUrl = getBaseUrl();
    const response = await authFetch(`${baseUrl}/fabric/stock-adjustment/${id}/pdf`);
    if (!response.ok) throw new Error('Failed to generate Stock Adjustment PDF');
    const blob = await response.blob();
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `Stock_Adjustment_${saNo || 'Voucher'}.pdf`);
    document.body.appendChild(link);
    link.click();
    link.parentNode.removeChild(link);
  },

  // ── Lot Transfer ───────────────────────────────────────────────────────
  async getLotTransfers() {
    return request('/fabric/lot-transfer');
  },

  async createLotTransfer(data) {
    return request('/fabric/lot-transfer', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  async autoLotTransfer() {
    return request('/fabric/auto-lot-transfer', {
      method: 'POST',
    });
  },

};
