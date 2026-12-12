import { request } from '../client';

export const designsApi = {
  // ─── Design Catalogue & Cloudflare R2 Uploads ──────────────────────────────────────
  async uploadImage(file, folder = 'designs') {
    if (file) {
      const name = file.name || '';
      const type = (file.type || '').toLowerCase();
      if (/\.tiff?$/i.test(name) || type === 'image/tiff' || type === 'image/tif') {
        throw new Error('TIFF files (.tif, .tiff) are not allowed. Please upload JPG, PNG, WEBP, or standard image formats.');
      }
    }

    let fileName = file?.name || 'upload.jpg';
    if (!/\.[a-zA-Z0-9]+$/.test(fileName) || fileName === 'blob') {
      const type = (file?.type || '').toLowerCase();
      let ext = '.jpg';
      if (type.includes('png')) ext = '.png';
      else if (type.includes('webp')) ext = '.webp';
      else if (type.includes('gif')) ext = '.gif';
      else if (type.includes('pdf')) ext = '.pdf';
      fileName = `${fileName === 'blob' ? 'upload' : fileName}${ext}`;
    }

    const formData = new FormData();
    formData.append('image', file, fileName);
    if (folder) formData.append('folder', folder);

    return request('/upload', {
      method: 'POST',
      body: formData
    });
  },

  async uploadDesignerImage(file, folder = 'sample_reference') {
    return this.uploadImage(file, folder);
  },

  async uploadComplaintAttachment(file, department = 'Digital_Print') {
    const cleanDept = String(department || 'General')
      .trim()
      .replace(/[^a-zA-Z0-9_\-\s]/g, '')
      .replace(/\s+/g, '_');
    const folder = `Complaints/${cleanDept}`;
    return this.uploadImage(file, folder);
  },

  async uploadChatAttachment(file, roomName = 'General') {
    const cleanRoom = String(roomName || 'General')
      .trim()
      .replace(/[^a-zA-Z0-9_\-\s]/g, '')
      .replace(/\s+/g, '_');
    const folder = `Chat/${cleanRoom}`;

    let originalName = file?.name || '';
    if (!originalName || originalName.toLowerCase() === 'blob' || originalName.toLowerCase() === 'blob.blob') {
      const ext = file?.type ? file.type.split('/')[1] || 'png' : 'png';
      originalName = `upload-${new Date().toISOString().replace(/[:.]/g, '-')}.${ext}`;
    } else if (file?.type === 'image/jpeg' && !/\.(jpe?g|jfif)$/i.test(originalName)) {
      originalName = originalName.replace(/\.[a-z0-9]+$/i, '') + '.jpg';
    } else if (file?.type === 'image/png' && !/\.png$/i.test(originalName)) {
      originalName = originalName.replace(/\.[a-z0-9]+$/i, '') + '.png';
    } else if (file?.type === 'image/webp' && !/\.webp$/i.test(originalName)) {
      originalName = originalName.replace(/\.[a-z0-9]+$/i, '') + '.webp';
    }

    const formData = new FormData();
    formData.append('file', file, originalName);
    formData.append('folder', folder);

    return request('/workspace/upload', {
      method: 'POST',
      body: formData
    });
  },

  async getDesigns(params = {}) {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => { if (v !== undefined && v !== null && v !== '') query.append(k, v); });
    const qs = query.toString() ? `?${query.toString()}` : '';
    return request(`/designs${qs}`);
  },

  async getDesignCatalogue(params = {}) {
    return this.getDesigns(params);
  },

  async createDesign(data) {
    return request('/designs', { method: 'POST', body: JSON.stringify(data) });
  },

  async updateDesign(id, data) {
    return request(`/designs/${id}`, { method: 'PUT', body: JSON.stringify(data) });
  },

  async deleteDesign(id) {
    return request(`/designs/${id}`, { method: 'DELETE' });
  },

  async getDesignCategories(params = {}) {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => { if (v !== undefined && v !== null && v !== '') query.append(k, v); });
    const qs = query.toString() ? `?${query.toString()}` : '';
    return request(`/designs/categories${qs}`);
  },

  async getNextDesignNumber(params = {}) {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => { if (v !== undefined && v !== null && v !== '') query.append(k, v); });
    const qs = query.toString() ? `?${query.toString()}` : '';
    return request(`/designs/next-number${qs}`);
  },

  async importPKDOrders(items) {
    return request('/designs/import-pkd-orders', { method: 'POST', body: JSON.stringify({ items }) });
  },

  // ─── Complaints Module ──────────────────────────────────────────────────────
  async getComplaints(params = {}) {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => { if (v !== undefined && v !== null && v !== '') query.append(k, v); });
    const qs = query.toString() ? `?${query.toString()}` : '';
    return request(`/complaints${qs}`);
  },

  async getNextComplaintNumber(companyEntity) {
    const qs = companyEntity ? `?companyEntity=${encodeURIComponent(companyEntity)}` : '';
    return request(`/complaints/next-number${qs}`);
  },

  async getComplaintAnalytics(params = {}) {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => { if (v !== undefined && v !== null && v !== '') query.append(k, v); });
    const qs = query.toString() ? `?${query.toString()}` : '';
    return request(`/complaints/analytics${qs}`);
  },

  async createComplaint(payload) {
    return request('/complaints', { method: 'POST', body: JSON.stringify(payload) });
  },

  async updateComplaint(id, payload) {
    return request(`/complaints/${id}`, { method: 'PUT', body: JSON.stringify(payload) });
  },

  async deleteComplaint(id) {
    return request(`/complaints/${id}`, { method: 'DELETE' });
  },

  async clearAllComplaints() {
    return request('/complaints/clear-all', { method: 'DELETE' });
  },

  async getComplaintById(id) {
    return request(`/complaints/${id}`);
  },

  async lookupOrderDetails(searchTerm) {
    return request(`/complaints/lookup-order?query=${encodeURIComponent(searchTerm)}`);
  },

  async addComplaintComment(id, payload) {
    return request(`/complaints/${id}/comments`, { method: 'POST', body: JSON.stringify(payload) });
  },

};
