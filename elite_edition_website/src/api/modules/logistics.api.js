import { request, requestWithOfflineQueue, authFetch, getBaseUrl, flushFloorQueue } from '../client';

export const logisticsApi = {
  // MYNTRA PPMP 6-STAGE LIFECYCLE API HELPERS
  async getMyntraConfig() {
    return request('/myntra/config');
  },

  async saveMyntraConfig(payload) {
    const body = typeof payload === 'object' && payload.merchantId ? payload : { merchantId: arguments[0], secretKey: arguments[1] };
    return request('/myntra/config', {
      method: 'POST',
      body: JSON.stringify(body)
    });
  },

  async refreshMyntraToken() {
    return request('/myntra/authorization/refresh_token', {
      method: 'POST'
    });
  },

  async getMyntraOrders() {
    return request('/myntra/orders');
  },

  async acceptMyntraOrder(id) {
    return request(`/myntra/order/${id}/accept`, {
      method: 'POST'
    });
  },

  async bulkAcceptMyntraOrders(orderIds) {
    return request('/myntra/orders/accept', {
      method: 'POST',
      body: JSON.stringify({ orderIds })
    });
  },

  async readyToDispatchMyntra(payload) {
    return request('/myntra/order/readyToDispatch', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  async readyToShipMyntra(barcodeOrPacketId) {
    return request('/myntra/order/readyToShip', {
      method: 'POST',
      body: JSON.stringify({ barcode: barcodeOrPacketId, packetId: barcodeOrPacketId })
    });
  },

  getMyntraShippingLabelUrl(packetId) {
    const base = getBaseUrl() || '/v1';
    return `${base}/myntra/packet/${packetId}/shippingLabel`;
  },

  getMyntraInvoiceUrl(packetId) {
    const base = getBaseUrl() || '/v1';
    return `${base}/myntra/packet/${packetId}/getDocument?type=invoice`;
  },

  async getMyntraCatalog() {
    return request('/myntra/catalog');
  },

  async addMyntraSku(data) {
    return request('/myntra/sku', {
      method: 'PUT',
      body: JSON.stringify(data)
    });
  },

  async mapMyntraWarehouse(data) {
    return request('/myntra/warehouse', {
      method: 'PUT',
      body: JSON.stringify(data)
    });
  },

  async syncMyntraInventory(data) {
    return request('/myntra/inventory/update', {
      method: 'PUT',
      body: JSON.stringify(data || {})
    });
  },

  async applyMyntraDiscount(data) {
    return request('/myntra/discount/override', {
      method: 'PUT',
      body: JSON.stringify(data)
    });
  },

  async getMyntraShipments() {
    return request('/myntra/shipments');
  },

  async markMyntraShipped(packetId) {
    return request(`/myntra/mock/packet/${packetId}/shipped`, {
      method: 'POST'
    });
  },

  async markShipped(packetId) {
    return this.markMyntraShipped(packetId);
  },

  async markMyntraDelivered(packetId) {
    return request(`/myntra/mock/packet/${packetId}/delivered`, {
      method: 'POST'
    });
  },

  async markDelivered(packetId) {
    return this.markMyntraDelivered(packetId);
  },

  async getMyntraReturns() {
    return request('/myntra/returns');
  },

  async lookupMyntraReturn(packetId) {
    return request(`/myntra/mock/return/${encodeURIComponent(packetId)}`);
  },

  async updateMyntraReturn(returnId, data) {
    return request(`/myntra/mock/return/${returnId}/update`, {
      method: 'POST',
      body: JSON.stringify(data)
    });
  },

  async injectMockMyntraOrder(data) {
    return request('/myntra/mock/order', {
      method: 'POST',
      body: JSON.stringify(data)
    });
  },

  async simulateMyntraCancellation(orderId) {
    return request(`/myntra/mock/order/${orderId}/itemCancellation`, {
      method: 'POST'
    });
  },

  async simulateMyntraHold(orderId) {
    return request(`/myntra/mock/order/${orderId}/onhold`, {
      method: 'POST'
    });
  },

  async simulateMyntraUnhold(orderId) {
    return request(`/myntra/mock/order/${orderId}/unhold`, {
      method: 'POST'
    });
  },

  async getMyntraWebhookEvents() {
    return request('/myntra/webhook/events');
  },

  async clearMyntraWebhookEvents() {
    return request('/myntra/webhook/events', {
      method: 'DELETE'
    });
  },

  async dispatchMyntraOrder(orderId, payload = {}) {
    return request('/myntra/order/readyToDispatch', {
      method: 'POST',
      body: JSON.stringify({ orderId, ...payload }),
    });
  },

  // --- Returns Engine ---
  async lookupUniwareOrder(data) {
    return request('/returns/lookup-order', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  async processReturn(data) {
    return request('/returns/process', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  async getReturns(status) {
    const query = status ? `?status=${status}` : '';
    return request(`/returns${query}`);
  },

  async markRefinished(returnId) {
    return request(`/returns/${returnId}/refinish`, {
      method: 'POST',
    });
  },

  // --- Print Settings Engine ---
  async getPrintConfig() {
    return request('/print-config');
  },

  async updatePrintConfig(data) {
    return request('/print-config/update', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  async getSystemLockStatus() {
    return request('/print-config/system-lock');
  },

  async setSystemLockStatus(isSystemLocked, message = '') {
    return request('/print-config/system-lock', {
      method: 'POST',
      body: JSON.stringify({ isSystemLocked, message }),
    });
  },

  // --- Stitching Settings Engine ---
  async getStitchingConfig() {
    return request('/stitching-config');
  },

  async updateStitchingConfig(data) {
    return request('/stitching-config/update', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  // ── Scan & Pack Station (AWB Logistics, Deliveries & Returns) ───────────
  async lookupAwb(code) {
    return request(`/scan-pack/lookup?code=${encodeURIComponent(code)}`);
  },

  async packAwbOrder(data) {
    return requestWithOfflineQueue('/scan-pack/pack', 'POST', data, 'Scan & Pack');
  },

  async markAwbDelivered(data) {
    return requestWithOfflineQueue('/scan-pack/deliver', 'POST', data, 'AWB Dispatch');
  },

  async processAwbReturn(data) {
    return requestWithOfflineQueue('/scan-pack/return', 'POST', data, 'AWB Return');
  },

  async getScanPackHistory({ limit, page, mode, search, startDate, endDate, courier, channel, status } = {}) {
    const params = new URLSearchParams();
    if (limit) params.append('limit', limit);
    if (page) params.append('page', page);
    if (mode && mode !== 'ALL') params.append('mode', mode);
    if (search) params.append('search', search);
    if (startDate) params.append('startDate', startDate);
    if (endDate) params.append('endDate', endDate);
    if (courier && courier !== 'ALL') params.append('courier', courier);
    if (channel && channel !== 'ALL') params.append('channel', channel);
    if (status && status !== 'ALL') params.append('status', status);
    const qs = params.toString();
    return request(`/scan-pack/history${qs ? `?${qs}` : ''}`);
  },

  async exportScanPackHistory({ mode, search, startDate, endDate, courier, channel, status } = {}) {
    const params = new URLSearchParams();
    params.append('export', 'true');
    if (mode && mode !== 'ALL') params.append('mode', mode);
    if (search) params.append('search', search);
    if (startDate) params.append('startDate', startDate);
    if (endDate) params.append('endDate', endDate);
    if (courier && courier !== 'ALL') params.append('courier', courier);
    if (channel && channel !== 'ALL') params.append('channel', channel);
    if (status && status !== 'ALL') params.append('status', status);
    const qs = params.toString();
    const res = await authFetch(`${getBaseUrl()}/scan-pack/history?${qs}`);
    if (!res.ok) throw new Error('Failed to download full dispatch history');
    const blob = await res.blob();
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ScanPack_Dispatch_History_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.URL.revokeObjectURL(url);
  },

  async logScan(data) {
    return requestWithOfflineQueue('/scan-pack/log-scan', 'POST', data, 'Floor Scan');
  },

  async syncOfflineFloorQueue() {
    return flushFloorQueue((ep, opts) => request(ep, opts));
  },

  async clearScanHistory(daysOld = 0) {
    return request('/scan-pack/history/clear', {
      method: 'DELETE',
      body: JSON.stringify({ daysOld }),
    });
  },

  async updateReturnClaim(id, data) {
    return request(`/scan-pack/return-claim/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  },

  async getManifestPending({ date, startDate, endDate, courier, channel } = {}) {
    const params = new URLSearchParams();
    if (date) params.append('date', date);
    if (startDate) params.append('startDate', startDate);
    if (endDate) params.append('endDate', endDate);
    if (courier && courier !== 'ALL') params.append('courier', courier);
    if (channel && channel !== 'ALL') params.append('channel', channel);
    return request(`/scan-pack/manifest/pending?${params.toString()}`);
  },

  async generateManifest(data) {
    return request('/scan-pack/manifest/generate', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  async getManifestList(params = {}) {
    const qs = new URLSearchParams(params).toString();
    return request(`/scan-pack/manifest/list${qs ? `?${qs}` : ''}`);
  },

  async getManifestById(manifestId) {
    return request(`/scan-pack/manifest/${manifestId}`);
  },

  async bulkMarkAwbDelivered(data) {
    return request('/scan-pack/bulk-deliver', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  async getCourierAnalytics({ startDate, endDate, courier, channel } = {}) {
    const params = new URLSearchParams();
    if (startDate) params.append('startDate', startDate);
    if (endDate) params.append('endDate', endDate);
    if (courier && courier !== 'ALL') params.append('courier', courier);
    if (channel && channel !== 'ALL') params.append('channel', channel);
    const qs = params.toString();
    return request(`/scan-pack/analytics${qs ? `?${qs}` : ''}`);
  },

};
