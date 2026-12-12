import { request } from '../client';

export const authApi = {
  // Auth
  async login(emailOrCredentials, password) {
    let emailVal = emailOrCredentials;
    let passwordVal = password;
    if (emailOrCredentials && typeof emailOrCredentials === 'object') {
      emailVal = emailOrCredentials.email || emailOrCredentials.username;
      passwordVal = emailOrCredentials.password;
    }
    const data = await request('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: emailVal, password: passwordVal }),
    });
    if (data.tokens) {
      if (data.tokens.access && data.tokens.access.token) {
        inMemoryAccessToken = data.tokens.access.token;
      }
      // Purge sensitive JWT tokens from localStorage to prevent XSS credential exfiltration.
      // Authentication is now backed by HttpOnly cookies (withCredentials: true).
      localStorage.removeItem('elite_auth_token');
      localStorage.removeItem('token');
      localStorage.removeItem('elite_refresh_token');
      if (data.user) {
        localStorage.setItem('elite_user', JSON.stringify(data.user));
      }
    }
    return data;
  },

  async employeeLogin(contactNumber, pin) {
    const data = await request('/auth/employee-login', {
      method: 'POST',
      body: JSON.stringify({ contactNumber, pin }),
    });
    if (data.tokens) {
      if (data.tokens.access && data.tokens.access.token) {
        inMemoryAccessToken = data.tokens.access.token;
      }
      localStorage.removeItem('elite_auth_token');
      localStorage.removeItem('token');
      localStorage.removeItem('elite_refresh_token');
      if (data.user) {
        localStorage.setItem('elite_user', JSON.stringify(data.user));
      }
    }
    return data;
  },

  async register(name, email, password) {
    return request('/auth/register', {
      method: 'POST',
      body: JSON.stringify({ name, email, password, role: 'user' }),
    });
  },

  logout(opts = {}) {
    const { skipRemote = false, skipBroadcast = false } = opts || {};
    const hadSessionToken = Boolean(inMemoryAccessToken);
    inMemoryAccessToken = null;
    inMemoryCsrfToken = null;
    shortGetCache.clear();
    inFlightGetRequests.clear();

    // Purge all user-scoped data, cache keys, and custom storage (SEC-007)
    try {
      const keysToRemove = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (
          k &&
          (k.startsWith('elite_') ||
            k.startsWith('QA-TEST') ||
            k.includes('material') ||
            k.includes('chat') ||
            k.includes('token') ||
            k.includes('user') ||
            k.includes('auth'))
        ) {
          keysToRemove.push(k);
        }
      }
      keysToRemove.forEach((k) => localStorage.removeItem(k));
    } catch (_) { }

    try {
      sessionStorage.clear();
    } catch (_) { }

    try {
      if (typeof window !== 'undefined' && 'caches' in window) {
        caches.keys().then((keys) => Promise.all(keys.map((k) => caches.delete(k)))).catch(() => { });
      }
    } catch (_) { }

    try {
      import('../../services/chatDB').then((m) => m.clearAllMessages()).catch(() => { });
      import('../../services/erpDB').then((m) => m.clearAllModuleCache()).catch(() => { });
    } catch (_) { }

    if (!skipRemote && (hadSessionToken || typeof window === 'undefined')) {
      request('/auth/logout', { method: 'POST', maxRetries: 0 }).catch(() => { });
    }
    if (!skipBroadcast) {
      try {
        import('../../utils/crossTabSync').then((m) => m.broadcastCrossTab('AUTH_LOGOUT'));
      } catch (_) { }
    }
  },

  getCurrentUser() {
    try {
      const userStr = localStorage.getItem('elite_user');
      return userStr ? JSON.parse(userStr) : null;
    } catch (e) {
      return null;
    }
  },

  async refreshCurrentUser() {
    const user = this.getCurrentUser();
    if (!user) return null;
    const userId = user.id || user._id;
    if (!userId) return user;

    if (this.isClientUser()) {
      try {
        let clientData = null;

        // 1. Use self-scoped endpoint to avoid 403 on admin-only /clients directory
        const meRes = await this.getMyClientProfile().catch(() => null);
        if (meRes && (meRes.data || meRes.client)) {
          clientData = meRes.data || meRes.client;
        }

        // 2. Fallback to getClientById (self-guarded) if id exists and no clientData found
        if (!clientData && userId) {
          const res = await this.getClientById(userId).catch(() => null);
          if (res && (res.data || res.client)) {
            clientData = res.data || res.client;
          }
        }

        if (clientData) {
          const updated = {
            ...user,
            ...clientData,
            id: clientData._id || userId,
            role: 'Client',
            isClient: true
          };
          localStorage.setItem('elite_user', JSON.stringify(updated));
          localStorage.setItem('elite_client_data', JSON.stringify(clientData));
          return updated;
        }
      } catch (e) {
        console.warn('Failed to refresh client user profile:', e);
      }
      return user;
    }

    try {
      const res = await request(`/users/${userId}`);
      if (res && res.user) {
        localStorage.setItem('elite_user', JSON.stringify(res.user));
        return res.user;
      }
    } catch (e) {
      console.warn('Failed to refresh current user profile:', e);
    }
    return user;
  },

  isAuthenticated() {
    return Boolean(inMemoryAccessToken || (typeof localStorage !== 'undefined' && localStorage.getItem('elite_user')));
  },

  // Users Management
  async getUsers(params = {}) {
    const queryParams = new URLSearchParams();
    Object.entries(params).forEach(([key, val]) => {
      if (val !== undefined && val !== null && val !== '') {
        queryParams.append(key, val);
      }
    });
    const queryString = queryParams.toString() ? `?${queryParams.toString()}` : '';
    return request(`/users${queryString}`);
  },

  async createUser(userData) {
    return request('/users', {
      method: 'POST',
      body: JSON.stringify(userData),
    });
  },

  async updateUser(id, updates) {
    return request(`/users/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(updates),
    });
  },

  async deleteUser(id) {
    return request(`/users/${id}`, {
      method: 'DELETE',
    });
  },

};
