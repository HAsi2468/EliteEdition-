import { request, requestWithOfflineQueue, authFetch, getBaseUrl } from '../client';
import { downloadOrPreviewPdf } from '../../utils/pdfDownloadService';

export const jobCardsApi = {
  // ─── Job Cards ─────────────────────────────────────────────────────────────
  async getJobCards(params = {}, options = {}) {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => { if (v) query.append(k, v); });
    const qs = query.toString() ? `?${query.toString()}` : '';
    return request(`/jobCards${qs}`, options);
  },

  async getJobCard(id) {
    return request(`/jobCards/${id}`);
  },

  async createJobCard(data) {
    return request('/jobCards', { method: 'POST', body: JSON.stringify(data) });
  },

  async placeClientBulkOrder(data) {
    return request('/jobCards/client-bulk-order', {
      method: 'POST',
      body: JSON.stringify(data)
    });
  },

  async updateJobCard(id, data) {
    return request(`/jobCards/${id}`, { method: 'PUT', body: JSON.stringify(data) });
  },

  async deleteJobCard(id) {
    return request(`/jobCards/${id}`, { method: 'DELETE' });
  },

  async syncFusingFromDelivery(cardId = null) {
    return request('/jobCards/sync-fusing-from-delivery', {
      method: 'POST',
      body: JSON.stringify(cardId ? { cardId } : {})
    });
  },

  async downloadJobCardPdf(id, jobNo = '') {
    const baseUrl = getBaseUrl();
    const response = await authFetch(`${baseUrl}/jobCards/pdf/${id}`);
    if (!response.ok) throw new Error('Failed to download Job Card PDF');
    const blob = await response.blob();
    downloadOrPreviewPdf(blob, `JobCard_${jobNo || 'preview'}.pdf`, { title: `Job Card #${jobNo || id}` });
  },

  async downloadBulkJobCardPdf(ids = [], fileName = 'Combined_Job_Cards.pdf') {
    if (!ids || ids.length === 0) return;
    const baseUrl = getBaseUrl();
    const response = await authFetch(`${baseUrl}/jobCards/bulk-pdf?ids=${ids.join(',')}`);
    if (!response.ok) throw new Error('Failed to generate combined Job Cards PDF');
    const blob = await response.blob();
    downloadOrPreviewPdf(blob, fileName, { title: 'Combined Job Cards' });
  },

  async getNextJobCardNo() {
    return request('/jobCards/next-number');
  },

  async calcExpTime(panna, pass, totalMtr, machineName) {
    const q = new URLSearchParams({ panna, pass, totalMtr, machineName });
    return request(`/jobCards/calc-exp-time?${q.toString()}`);
  },

  async calculatePrintCost(data) {
    return request('/jobCards/calc-cost', { method: 'POST', body: JSON.stringify(data) });
  },

  async updateJobStage(id, data) {
    return request(`/jobCards/${id}/stage`, { method: 'PATCH', body: JSON.stringify(data) });
  },

  async updateJobProofing(id, data) {
    return request(`/jobCards/${id}/proofing`, { method: 'PATCH', body: JSON.stringify(data) });
  },

  // ─── Garment Manufacturing ERP (Elite Stitching) ─────────────────────────
  async getGarmentJobCards(params = {}) {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => { if (v !== undefined && v !== null && v !== '') query.append(k, v); });
    const qs = query.toString() ? `?${query.toString()}` : '';
    return request(`/garment-jobcards${qs}`);
  },

  async getGarmentJobCardById(id) {
    return request(`/garment-jobcards/${id}`);
  },

  async createGarmentJobCard(payload) {
    return request('/garment-jobcards', { method: 'POST', body: JSON.stringify(payload) });
  },

  async updateGarmentJobCard(id, payload) {
    return request(`/garment-jobcards/${id}`, { method: 'PUT', body: JSON.stringify(payload) });
  },

  async advanceGarmentJobCardStage(id, payload = {}) {
    return request(`/garment-jobcards/${id}/advance-stage`, { method: 'PUT', body: JSON.stringify(payload) });
  },

  async deleteGarmentJobCard(id) {
    return request(`/garment-jobcards/${id}`, { method: 'DELETE' });
  },

  async getNextGarmentJobNumber() {
    return request('/garment-jobcards/next-number');
  },

  async getGarmentJobCardAnalytics(params = {}) {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => { if (v !== undefined && v !== null && v !== '') query.append(k, v); });
    const qs = query.toString() ? `?${query.toString()}` : '';
    return request(`/garment-jobcards/analytics${qs}`);
  },

  // ─── Machine Print Logs ──────────────────────────────────────────────────
  async createJobPrintLog(data) {
    return requestWithOfflineQueue('/jobPrintLogs', 'POST', data, 'Print Log');
  },

  async getJobPrintLogs(params = {}) {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => { if (v !== undefined && v !== null && v !== '') query.append(k, v); });
    const qs = query.toString() ? `?${query.toString()}` : '';
    return request(`/jobPrintLogs${qs}`);
  },

  async getJobCardPrintLogs(jobNoOrId) {
    return request(`/jobPrintLogs/job/${jobNoOrId}`);
  },

  async updateJobPrintLog(id, data) {
    const cleanData = data && typeof data === 'object' ? { ...data } : {};
    delete cleanData._id;
    delete cleanData.id;
    delete cleanData.matchedJob;
    delete cleanData.__v;
    delete cleanData.createdAt;
    delete cleanData.updatedAt;
    delete cleanData.created_date_time;
    delete cleanData.updated_date_time;
    return request(`/jobPrintLogs/${id}`, { method: 'PUT', body: JSON.stringify(cleanData) });
  },

  async deleteJobPrintLog(id) {
    return request(`/jobPrintLogs/${id}`, { method: 'DELETE' });
  },

  // ─── Machine Fusing Logs ──────────────────────────────────────────────────
  async createJobFusingLog(data) {
    return requestWithOfflineQueue('/jobFusingLogs', 'POST', data, 'Fusing Log');
  },

  async getJobFusingLogs(params = {}) {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => { if (v !== undefined && v !== null && v !== '') query.append(k, v); });
    const qs = query.toString() ? `?${query.toString()}` : '';
    return request(`/jobFusingLogs${qs}`);
  },

  async getJobCardFusingLogs(jobNoOrId) {
    return request(`/jobFusingLogs/job/${jobNoOrId}`);
  },

  async updateJobFusingLog(id, data) {
    return request(`/jobFusingLogs/${id}`, { method: 'PUT', body: JSON.stringify(data) });
  },

  async deleteJobFusingLog(id) {
    return request(`/jobFusingLogs/${id}`, { method: 'DELETE' });
  },

};
