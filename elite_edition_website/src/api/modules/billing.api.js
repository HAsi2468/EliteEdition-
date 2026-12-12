import { request, authFetch, getBaseUrl } from '../client';
import { downloadOrPreviewPdf } from '../../utils/pdfDownloadService';

export const billingApi = {
  async getInfraBills() {
    return request('/infra-bills', { method: 'GET' });
  },

  async createInfraBill(payload) {
    return request('/infra-bills', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async updateInfraBill(id, payload) {
    return request(`/infra-bills/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  async deleteInfraBill(id) {
    return request(`/infra-bills/${id}`, { method: 'DELETE' });
  },

  async getAwsLiveCost(params = {}) {
    const q = new URLSearchParams();
    if (params.startDate) q.append('startDate', params.startDate);
    if (params.endDate) q.append('endDate', params.endDate);
    if (params.exchangeRate) q.append('exchangeRate', params.exchangeRate);
    const qs = q.toString() ? `?${q.toString()}` : '';
    return request(`/infra-bills/aws-live${qs}`, { method: 'GET' });
  },

  async syncAwsCosts(payload = {}) {
    return request('/infra-bills/aws-sync', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async downloadInfraBillInvoicePdf(id, month) {
    const baseUrl = getBaseUrl();
    const url = `${baseUrl}/infra-bills/${id}/invoice-pdf`;
    const response = await authFetch(url);
    if (!response.ok) throw new Error('Failed to download Infrastructure Invoice PDF');
    const blob = await response.blob();
    const safeMonth = (month || 'Bill').replace(/\s+/g, '_');
    const fileName = `Infrastructure_Invoice_${safeMonth}.pdf`;
    downloadOrPreviewPdf(blob, fileName, { title: `Infrastructure Invoice - ${month || ''}` });
  },

  async recordInfraBillPayment(id, payload) {
    return request(`/infra-bills/${id}/pay`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async deleteLotTransfer(refId) {
    return request(`/fabric/lot-transfer/${encodeURIComponent(refId)}`, {
      method: 'DELETE',
    });
  },

  // ── Billing & Invoicing Department ───────────────────────────────────────
  async getBillingDashboardStats(companyEntity = 'Elite Online') {
    const entity = typeof companyEntity === 'object' && companyEntity !== null
      ? (companyEntity.companyEntity || 'Elite Online')
      : companyEntity;
    return request(`/billing/dashboard-stats?companyEntity=${encodeURIComponent(entity || 'Elite Online')}`);
  },

  async getBillingInvoices(params = {}) {
    const query = new URLSearchParams(params);
    return request(`/billing/invoices?${query.toString()}`);
  },

  async getGstr1Table12Summary(params = {}) {
    const query = new URLSearchParams(params);
    return request(`/billing/reports/gstr1-table12?${query.toString()}`);
  },

  async getNextInvoiceNo(companyEntity = 'Elite Digital Print') {
    return request(`/billing/invoices/next-no?companyEntity=${encodeURIComponent(companyEntity)}`);
  },

  async getBillingInvoiceById(id) {
    return request(`/billing/invoices/${id}`);
  },

  async createBillingInvoice(data) {
    return request('/billing/invoices', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  async mergeChallansToInvoice(challanIds) {
    return request('/billing/merge-challans', {
      method: 'POST',
      body: JSON.stringify({ challanIds }),
    });
  },

  async updateBillingInvoice(id, data) {
    return request(`/billing/invoices/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  },

  async deleteBillingInvoice(id) {
    return request(`/billing/invoices/${id}`, { method: 'DELETE' });
  },

  async recordInvoicePayment(id, data) {
    return request(`/billing/invoices/${id}/payment`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  // ── Delivery Challans (Corporate & Fashion entities: Sobise, EE, EF) ─────
  async getDeliveryChallans(params = {}) {
    const query = new URLSearchParams(params);
    return request(`/delivery-challans?${query.toString()}`);
  },

  async getNextDeliveryChallanNo(companyEntity = 'Sobise') {
    return request(`/delivery-challans/next-no?companyEntity=${encodeURIComponent(companyEntity)}`);
  },

  async getDeliveryChallanById(id) {
    return request(`/delivery-challans/${id}`);
  },

  async createDeliveryChallan(data) {
    return request('/delivery-challans', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  async updateDeliveryChallan(id, data) {
    return request(`/delivery-challans/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  },

  async deleteDeliveryChallan(id) {
    return request(`/delivery-challans/${id}`, {
      method: 'DELETE',
    });
  },

  async convertDeliveryChallanToInvoice(id) {
    return request(`/delivery-challans/${id}/convert-to-invoice`, {
      method: 'POST',
    });
  },

  async downloadDeliveryChallanPdf(id, challanNo) {
    const baseUrl = getBaseUrl();
    const url = `${baseUrl}/delivery-challans/${id}/pdf`;
    const response = await authFetch(url);
    if (!response.ok) throw new Error('Failed to generate Delivery Challan PDF');
    const blob = await response.blob();
    const pdfName = `Delivery_Challan_${challanNo || 'Draft'}.pdf`;
    downloadOrPreviewPdf(blob, pdfName, { title: `Delivery Challan #${challanNo || 'Draft'}` });
  },

  async downloadInvoicePdf(id, invoiceNo, duplicate = false) {
    const t0 = performance.now();
    const baseUrl = getBaseUrl();
    const url = `${baseUrl}/billing/invoices/${id}/pdf?nocache=true&t=${Date.now()}${duplicate ? '&duplicate=true' : ''}`;
    const response = await authFetch(url);
    if (!response.ok) {
      let errMsg = 'Failed to generate Invoice PDF';
      try {
        const text = await response.text();
        if (text) {
          try {
            const j = JSON.parse(text);
            errMsg = j.message || j.error || text;
          } catch (_) {
            if (text.length < 150) errMsg = text;
          }
        }
      } catch (_) { }
      throw new Error(errMsg);
    }
    const blob = await response.blob();
    const pdfName = `Tax_Invoice_${invoiceNo || 'Draft'}${duplicate ? '_with_Duplicate' : ''}.pdf`;
    downloadOrPreviewPdf(blob, pdfName, { title: `Tax Invoice #${invoiceNo || 'Draft'}` });
    console.log(`[PDF Download] Generated & downloaded in ${(performance.now() - t0).toFixed(0)}ms`);
  },

  async downloadLedgerPdf(html, title = 'Ledger_Statement') {
    const baseUrl = getBaseUrl();
    const url = `${baseUrl}/billing/ledger-pdf`;
    const response = await authFetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ html, title })
    });
    if (!response.ok) {
      let errMsg = 'Failed to generate Ledger PDF';
      try {
        const text = await response.text();
        if (text) errMsg = text;
      } catch (_) { }
      throw new Error(errMsg);
    }
    const blob = await response.blob();
    const cleanName = title.endsWith('.pdf') ? title : `${title}.pdf`;
    downloadOrPreviewPdf(blob, cleanName, { title: title.replace(/\.pdf$/i, '').replace(/[-_]/g, ' ') });
    return blob;
  },

  async downloadBulkInvoicesPdf(ids = [], fileName = 'Combined_Invoices.pdf') {
    if (!ids || ids.length === 0) return;
    const t0 = performance.now();
    const baseUrl = getBaseUrl();
    const url = `${baseUrl}/billing/invoices-bulk-pdf?nocache=true&t=${Date.now()}&ids=${ids.join(',')}`;
    const response = await authFetch(url);
    if (!response.ok) {
      let errMsg = 'Failed to generate combined Invoices PDF';
      try {
        const text = await response.text();
        if (text) {
          try {
            const j = JSON.parse(text);
            errMsg = j.message || j.error || text;
          } catch (_) {
            if (text.length < 150) errMsg = text;
          }
        }
      } catch (_) { }
      throw new Error(errMsg);
    }
    const blob = await response.blob();
    downloadOrPreviewPdf(blob, fileName, { title: 'Combined Invoices' });
    console.log(`[Bulk PDF Download] Generated & downloaded combined PDF in ${(performance.now() - t0).toFixed(0)}ms`);
  },

  // Billing Customers
  async getBillingCustomers(companyEntity = 'Elite Online') {
    return request(`/billing/customers?companyEntity=${encodeURIComponent(companyEntity)}`);
  },

  async createBillingCustomer(data) {
    return request('/billing/customers', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  async updateBillingCustomer(id, data) {
    return request(`/billing/customers/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  },

  async deleteBillingCustomer(id) {
    return request(`/billing/customers/${id}`, { method: 'DELETE' });
  },

  // Billing Vendors
  async getBillingVendors(companyEntity = 'Elite Digital Prints') {
    return request(`/billing/vendors?companyEntity=${encodeURIComponent(companyEntity)}`);
  },

  async createBillingVendor(data) {
    return request('/billing/vendors', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  async updateBillingVendor(id, data) {
    return request(`/billing/vendors/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  },

  async deleteBillingVendor(id) {
    return request(`/billing/vendors/${id}`, { method: 'DELETE' });
  },

  // Billing Items
  async getBillingItems(companyEntity = 'Elite Online') {
    return request(`/billing/items?companyEntity=${encodeURIComponent(companyEntity)}`);
  },

  async createBillingItem(data) {
    return request('/billing/items', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  async updateBillingItem(id, data) {
    return request(`/billing/items/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  },

  async deleteBillingItem(id) {
    return request(`/billing/items/${id}`, { method: 'DELETE' });
  },

  // Company Settings
  async getCompanySettings(companyEntity = 'Elite Online') {
    return request(`/billing/company-settings?companyEntity=${encodeURIComponent(companyEntity)}`);
  },

  async updateCompanySettings(data) {
    return request('/billing/company-settings', {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  },

  async lookupPincode(pincode) {
    return request(`/billing/lookup-pincode/${encodeURIComponent(pincode)}`);
  },

  async lookupLocation(query) {
    return request(`/billing/lookup-location?query=${encodeURIComponent(query)}`);
  },

  // Purchases CRUD
  async getNextPurchaseNo(companyEntity = 'Elite Digital Prints') {
    return request(`/billing/purchases/next-no?companyEntity=${encodeURIComponent(companyEntity)}`);
  },

  async getBillingPurchases(companyEntity = '', search = '') {
    const query = new URLSearchParams();
    if (companyEntity) query.append('companyEntity', companyEntity);
    if (search) query.append('search', search);
    return request(`/billing/purchases?${query.toString()}`);
  },

  async createBillingPurchase(data) {
    return request('/billing/purchases', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  async bulkSyncBillingPurchases(purchases) {
    return request('/billing/purchases/bulk-sync', {
      method: 'POST',
      body: JSON.stringify({ purchases }),
    });
  },

  async updateBillingPurchase(id, data) {
    return request(`/billing/purchases/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  },

  async deleteBillingPurchase(id, params = {}) {
    const q = new URLSearchParams();
    if (params.purchaseNo) q.append('purchaseNo', params.purchaseNo);
    if (params.vendorName) q.append('vendorName', params.vendorName);
    const qs = q.toString() ? `?${q.toString()}` : '';
    return request(`/billing/purchases/${id}${qs}`, { method: 'DELETE' });
  },

};
