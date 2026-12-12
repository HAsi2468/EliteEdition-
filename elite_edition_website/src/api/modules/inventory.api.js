import { request } from '../client';

export const inventoryApi = {
  async getInventory(search = '', facility = '') {
    const params = [];
    if (search) params.push(`search=${encodeURIComponent(search)}`);
    if (facility && facility !== 'All') params.push(`facility=${encodeURIComponent(facility)}`);
    params.push('excludeUniware=true');
    const query = '?' + params.join('&');
    return request(`/inventory${query}`);
  },

  async createInventory(item) {
    return request('/inventory', {
      method: 'POST',
      body: JSON.stringify(item),
    });
  },

  async bulkInward(items) {
    return request('/inventory/bulk-inward', {
      method: 'POST',
      body: JSON.stringify(items),
    });
  },

  async updateInventory(id, updates) {
    return request(`/inventory/${id}`, {
      method: 'PUT',
      body: JSON.stringify(updates),
    });
  },

  async deleteInventory(id) {
    return request(`/inventory/${id}`, {
      method: 'DELETE',
    });
  },

  // Sales Orders
  async getSales(params = {}) {
    const queryParams = new URLSearchParams();
    Object.entries(params).forEach(([key, val]) => {
      if (val !== undefined && val !== null && val !== '') {
        queryParams.append(key, val);
      }
    });
    const queryString = queryParams.toString() ? `?${queryParams.toString()}` : '';
    return request(`/products/get_orders${queryString}`);
  },

  // Stock Outward
  async createStockOut(data) {
    return request('/stockOut', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  async getParties(params = {}) {
    const qs = new URLSearchParams();
    Object.entries(params || {}).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') qs.append(k, v);
    });
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request(`/party${suffix}`);
  },

  // Get party by SKU for Returns UI
  async getPartyBySku(sku) {
    return request(`/inventory/party/${sku}`);
  },

  async createParty(data) {
    return request('/party', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  async updateParty(id, data) {
    return request(`/party/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  },

  async deleteParty(id) {
    return request(`/party/${id}`, {
      method: 'DELETE',
    });
  },

  // Vendors
  async getVendors() {
    return request('/vendor');
  },

  async createVendor(data) {
    return request('/vendor', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  async updateVendor(id, data) {
    return request(`/vendor/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  },

  async deleteVendor(id) {
    return request(`/vendor/${id}`, {
      method: 'DELETE',
    });
  },

  // Storage Facilities
  async getFacilities() {
    return request('/facilities');
  },

  async createFacility(data) {
    return request('/facilities', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  async updateFacility(id, data) {
    return request(`/facilities/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  },

  async deleteFacility(id) {
    return request(`/facilities/${id}`, {
      method: 'DELETE',
    });
  },

  // Fabric Vendors
  async getFabricVendors() {
    return request('/fabric-vendors');
  },

  async createFabricVendor(data) {
    return request('/fabric-vendors', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  async updateFabricVendor(id, data) {
    return request(`/fabric-vendors/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  },

  async deleteFabricVendor(id) {
    return request(`/fabric-vendors/${id}`, {
      method: 'DELETE',
    });
  },

  // Products Catalog Cache (namespaced per active company)
  _productsCatalogCache: {},
  _productsCatalogCacheTime: {},
  async getProductsCatalog(params = {}) {
    const { limit = 10000, search, forceRefresh = false } = (typeof params === 'object' && params !== null) ? params : {};
    const deptKey = (() => {
      try { return localStorage.getItem('elite_active_department') || localStorage.getItem('elite_active_dept') || 'default'; } catch { return 'default'; }
    })();
    const now = Date.now();
    if (!forceRefresh && !search && this._productsCatalogCache[deptKey] && (now - (this._productsCatalogCacheTime[deptKey] || 0) < 60000)) {
      return this._productsCatalogCache[deptKey];
    }
    const query = new URLSearchParams();
    query.set('limit', limit);
    if (search) query.set('search', search);

    const result = await request(`/products/list?${query.toString()}`);
    if (!search && result) {
      this._productsCatalogCache[deptKey] = result;
      this._productsCatalogCacheTime[deptKey] = now;
    }
    return result;
  },

  async createProductCatalog(data) {
    this._productsCatalogCache = {};
    return request('/products', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  async updateProductCatalog(id, data) {
    this._productsCatalogCache = null;
    return request(`/products/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  },

  async deleteProductCatalog(id) {
    this._productsCatalogCache = null;
    return request(`/products/${id}`, {
      method: 'DELETE',
    });
  },

  async lookupUniwareSku(sku) {
    return request(`/products/lookup-uniware-sku?sku=${encodeURIComponent(sku)}`);
  },

  async syncMissingProducts() {
    return request('/products/fetchMissingProduct');
  },

  async resetAndSyncUniwareSkus() {
    return request('/products/reset-and-sync-uniware-skus', {
      method: 'POST',
    });
  },

  // Stock Out Logs
  async getStockOuts(facility = '') {
    const params = new URLSearchParams();
    if (facility && facility !== 'All') params.append('facility', facility);
    const query = params.toString() ? `?${params.toString()}` : '';
    return request(`/stockOut${query}`);
  },

};
