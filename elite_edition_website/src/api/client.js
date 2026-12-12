/**
 * Core HTTP Transport Client
 * Handles Auth header injection, silent JWT refresh on 401, CSRF rotation on 403,
 * idempotency keys + bounded retries, short GET micro-cache/deduplication, and offline queuing.
 */
import { silentAuth } from '../services/authInterceptor';
import {
  enqueueFloorAction,
  flushFloorQueue,
  initOfflineFloorQueueSync,
  isLikelyNetworkError,
} from '../services/offlineFloorQueue';
import { ENV } from '../config/env';
import { ApiClientError, isTransientNetworkError, parseApiErrorResponse } from './errors';
import { getAccessToken, getInMemoryToken, setInMemoryToken } from './tokenStore';

const DEFAULT_URL = ENV.API_BASE_URL;
export const isLocalhost = typeof window !== 'undefined' && (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

export const getBaseUrl = () => {
  if (typeof localStorage !== 'undefined') {
    localStorage.removeItem('elite_api_base_url');
  }
  return DEFAULT_URL;
};

export const setBaseUrl = (url) => {
  let cleaned = url.trim();
  if (cleaned.endsWith('/')) cleaned = cleaned.slice(0, -1);
  if (!cleaned.endsWith('/v1')) cleaned = `${cleaned}/v1`;
  localStorage.setItem('elite_api_base_url', cleaned);
};

// In-Memory Token Store: Keeps JWTs out of window.localStorage to block XSS token exfiltration
export { setInMemoryToken, getInMemoryToken, getAccessToken };
export const isAuthenticated = () => Boolean(getInMemoryToken() || (typeof localStorage !== 'undefined' && localStorage.getItem('elite_user')));

export const authFetch = async (url, options = {}) => {
  const token = getInMemoryToken();
  const headers = {
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...options.headers,
  };
  let res = await fetch(url, {
    ...options,
    headers,
    credentials: 'include',
  });

  if (res.status === 401 && !options._authRetried) {
    try {
      const freshToken = await silentAuth.getFreshAccessToken();
      if (freshToken) {
        setInMemoryToken(freshToken);
        res = await fetch(url, {
          ...options,
          _authRetried: true,
          headers: { ...options.headers, Authorization: `Bearer ${freshToken}` },
          credentials: 'include',
        });
      }
    } catch (e) {
      console.warn('[authFetch] Auto-refresh on 401 failed:', e?.message || e);
    }
  }

  return res;
};

let inMemoryCsrfToken = null;
let csrfRefreshPromise = null;

export const getCsrfTokenFromCookie = () => {
  if (typeof document === 'undefined') return null;
  const match = document.cookie.match(/(?:^|;\s*)(?:XSRF-TOKEN|csrf_token)=([^;]+)/);
  if (match && match[1]) {
    try {
      return decodeURIComponent(match[1]);
    } catch {
      return match[1];
    }
  }
  return null;
};

export const fetchCsrfToken = async () => {
  if (csrfRefreshPromise) return csrfRefreshPromise;
  csrfRefreshPromise = (async () => {
    try {
      const baseUrl = getBaseUrl();
      const res = await fetch(`${baseUrl}/auth/csrf-token`, {
        method: 'GET',
        credentials: 'include',
        headers: { 'Cache-Control': 'no-cache' },
      });
      if (res.ok) {
        const data = await res.json();
        const token = data.csrfToken || data.token || getCsrfTokenFromCookie();
        if (token) {
          inMemoryCsrfToken = token;
          return token;
        }
      }
    } catch (e) {
      console.warn('[CSRF] Failed to fetch fresh CSRF token:', e?.message || e);
    } finally {
      csrfRefreshPromise = null;
    }
    return inMemoryCsrfToken || getCsrfTokenFromCookie();
  })();
  return csrfRefreshPromise;
};

export const generateIdempotencyKey = () => {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return 'idem_' + Math.random().toString(36).substring(2, 15) + '_' + Date.now();
};

const getBackoffDelay = (attempt) => {
  const baseDelays = [250, 750, 2000];
  const base = baseDelays[attempt - 1] || 2000;
  return base + Math.floor(Math.random() * (base * 0.2));
};

const inFlightGetRequests = new Map();
const shortGetCache = new Map();
const SHORT_CACHE_DEFAULT_MS = 8000;
const SHORT_CACHE_LONG_MS = 30000;

const getShortCacheTtl = (cleanPath) => {
  if (
    cleanPath.includes('/notifications/vapid-key') ||
    cleanPath.includes('/billing/company-settings') ||
    cleanPath.includes('/communication/users') ||
    cleanPath.includes('/print-config') ||
    cleanPath.includes('/positions') ||
    cleanPath.includes('/party') ||
    cleanPath.includes('/designs') ||
    cleanPath.includes('/vendor') ||
    cleanPath.includes('/raw-materials')
  ) {
    return SHORT_CACHE_LONG_MS;
  }
  return SHORT_CACHE_DEFAULT_MS;
};

export const invalidateShortGetCache = () => {
  shortGetCache.clear();
};

export const resetClientSessionState = () => {
  inMemoryCsrfToken = null;
  shortGetCache.clear();
  inFlightGetRequests.clear();
};

const _executeRequest = async (path, options = {}, methodOverride, isMutatingOverride) => {
  const method = methodOverride || (options.method || 'GET').toUpperCase();
  const isMutating = isMutatingOverride !== undefined ? isMutatingOverride : ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method);

  let idempotencyKey =
    options.headers?.['Idempotency-Key'] ||
    options.headers?.['idempotency-key'] ||
    options.idempotencyKey ||
    null;

  if (isMutating && !idempotencyKey) {
    idempotencyKey = generateIdempotencyKey();
  }

  const canRetry = !isMutating || Boolean(idempotencyKey);
  const maxRetries = options.maxRetries ?? (canRetry ? 3 : 0);
  let attempt = 0;

  while (attempt <= maxRetries) {
    attempt++;
    const baseUrl = getBaseUrl();
    const token = getInMemoryToken();
    const activeCompanyId = typeof localStorage !== 'undefined' ? (localStorage.getItem('elite_active_department') || '') : '';

    let csrfToken = null;
    if (isMutating) {
      csrfToken = inMemoryCsrfToken || getCsrfTokenFromCookie();
      if (!csrfToken && typeof window !== 'undefined') {
        csrfToken = await fetchCsrfToken();
      }
    }

    const headers = {
      ...(options.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(activeCompanyId ? { 'X-Company-Id': activeCompanyId } : {}),
      ...(csrfToken ? { 'X-CSRF-Token': csrfToken } : {}),
      ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
      'Cache-Control': 'no-store, no-cache, must-revalidate',
      Pragma: 'no-cache',
      ...options.headers,
    };

    const timeoutMs = options.timeout || 120000;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

    const cleanPath = typeof path === 'string' ? path.replace(/[\uD800-\uDFFF]/g, '') : path;
    let response;
    try {
      response = await fetch(`${baseUrl}${cleanPath}`, {
        ...options,
        credentials: options.credentials || 'include',
        cache: 'no-store',
        headers,
        signal: options.signal || controller.signal,
      });
    } catch (err) {
      clearTimeout(timeoutId);
      if (err.name === 'AbortError') {
        if (options.signal?.aborted) {
          throw new ApiClientError('Request canceled by navigation or search filter change', {
            status: 0,
            code: 'REQUEST_CANCELED',
            isCanceled: true,
          });
        }
        throw new ApiClientError(`Request timed out after ${Math.round(timeoutMs / 1000)}s.`, {
          status: 408,
          code: 'REQUEST_TIMEOUT',
          isTimeout: true,
        });
      }

      const isTransient = isTransientNetworkError(err);
      if (isTransient && attempt <= maxRetries && canRetry) {
        await new Promise((r) => setTimeout(r, getBackoffDelay(attempt)));
        continue;
      }

      if (isTransient && isMutating && !cleanPath.includes('/auth/')) {
        try {
          const { queueOfflineMutation } = await import('../services/offlineSyncQueue');
          let parsedData = null;
          if (options.body) {
            try {
              parsedData = typeof options.body === 'string' ? JSON.parse(options.body) : options.body;
            } catch {
              parsedData = options.body;
            }
          }
          await queueOfflineMutation({
            url: cleanPath,
            method,
            data: parsedData,
            headers: options.headers || {},
            companyEntity: activeCompanyId,
          });
          return {
            success: true,
            offlineQueued: true,
            message: 'Transaction saved to local offline database. It will sync automatically as soon as connection is restored.',
          };
        } catch (queueErr) {
          console.warn('[OfflineQueue] Fallback queue failed:', queueErr);
        }
      }

      throw new ApiClientError(err.message || 'Server connection failed. Please check network.', {
        status: 0,
        code: 'NETWORK_ERROR',
        isNetworkError: true,
      });
    } finally {
      clearTimeout(timeoutId);
    }

    if (response.status === 403 && isMutating && !options._csrfRetried) {
      try {
        const cloned = response.clone();
        const errJson = await cloned.json();
        if (errJson?.error && typeof errJson.error === 'string' && errJson.error.startsWith('CSRF_TOKEN_')) {
          inMemoryCsrfToken = null;
          await fetchCsrfToken();
          return _executeRequest(
            path,
            { ...options, _csrfRetried: true, headers: { ...options.headers, 'Idempotency-Key': idempotencyKey } },
            method,
            isMutating
          );
        }
      } catch { }
    }

    const isAuthRoute =
      path.includes('/auth/login') ||
      path.includes('/auth/refresh') ||
      path.includes('/auth/register') ||
      path.includes('/auth/logout');
    if (response.status === 401 && !options._authRetried && !isAuthRoute) {
      try {
        const freshAccessToken = await silentAuth.getFreshAccessToken();
        return _executeRequest(
          path,
          {
            ...options,
            _authRetried: true,
            headers: {
              ...options.headers,
              Authorization: `Bearer ${freshAccessToken}`,
              ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
            },
          },
          method,
          isMutating
        );
      } catch {
        throw new ApiClientError('Your session has expired. Please log in again.', {
          status: 401,
          code: 'SESSION_EXPIRED',
        });
      }
    }

    if ((response.status === 502 || response.status === 503 || response.status === 504) && attempt <= maxRetries && canRetry) {
      await new Promise((r) => setTimeout(r, getBackoffDelay(attempt)));
      continue;
    }

    if (!response.ok) {
      throw await parseApiErrorResponse(response);
    }

    const json = await response.json();
    if (json && json.requiresApproval && typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('elite-approval-submitted', { detail: json }));
      window.dispatchEvent(new CustomEvent('elite-data-refresh'));
      import('../components/NotificationToast')
        .then(({ triggerPushNotification }) => {
          triggerPushNotification(
            '🛡️ Submitted for Admin Approval',
            json.message || 'Your changes have been submitted to the Admin Review & Approvals Queue.',
            'info'
          );
        })
        .catch(() => { });
    }
    return json;
  }
};

export const request = async (path, options = {}) => {
  const method = (options.method || 'GET').toUpperCase();
  const isMutating = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method);
  const rawCleanPath = typeof path === 'string' ? path.replace(/[\uD800-\uDFFF]/g, '') : path;

  if (isMutating) {
    shortGetCache.clear();
  }

  if (method === 'GET' && !options.signal && !options.bypassDedupe && !rawCleanPath.includes('/auth/')) {
    const cacheCompany = typeof localStorage !== 'undefined' ? (localStorage.getItem('elite_active_department') || '') : '';
    const dedupeKey = `${getBaseUrl()}::${rawCleanPath}::${cacheCompany}::${getInMemoryToken() ? 'auth' : 'anon'}`;

    if (!options.noCache && shortGetCache.has(dedupeKey)) {
      const entry = shortGetCache.get(dedupeKey);
      if (Date.now() - entry.time < getShortCacheTtl(rawCleanPath)) {
        return JSON.parse(entry.serialized);
      }
      shortGetCache.delete(dedupeKey);
    }

    if (inFlightGetRequests.has(dedupeKey)) {
      return inFlightGetRequests.get(dedupeKey).then((res) => (res && typeof res === 'object' ? JSON.parse(JSON.stringify(res)) : res));
    }

    const inflightPromise = _executeRequest(path, options, method, isMutating)
      .then((json) => {
        if (!options.noCache && json && typeof json === 'object' && json.success !== false) {
          try {
            const serialized = JSON.stringify(json);
            if (serialized.length <= 2 * 1024 * 1024) {
              shortGetCache.set(dedupeKey, { serialized, time: Date.now() });
              if (shortGetCache.size > 120) {
                const oldestKey = shortGetCache.keys().next().value;
                if (oldestKey) shortGetCache.delete(oldestKey);
              }
            }
          } catch (_) { }
        }
        return json;
      })
      .finally(() => {
        inFlightGetRequests.delete(dedupeKey);
      });

    inFlightGetRequests.set(dedupeKey, inflightPromise);
    return inflightPromise;
  }

  return _executeRequest(path, options, method, isMutating);
};

export async function requestWithOfflineQueue(endpoint, method, data, label) {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    await enqueueFloorAction({ endpoint, method, body: data, label });
    return {
      success: true,
      queuedOffline: true,
      message: `${label} saved offline — will auto-sync when Wi-Fi returns.`,
    };
  }
  try {
    return await request(endpoint, { method, body: JSON.stringify(data) });
  } catch (err) {
    if (isLikelyNetworkError(err)) {
      await enqueueFloorAction({ endpoint, method, body: data, label });
      return {
        success: true,
        queuedOffline: true,
        message: `${label} saved offline — will auto-sync when Wi-Fi returns.`,
      };
    }
    throw err;
  }
}

if (typeof window !== 'undefined') {
  initOfflineFloorQueueSync((ep, opts) => request(ep, opts));
}

export const httpMethods = {
  post(path, data, options = {}) {
    return request(path, {
      ...options,
      method: 'POST',
      body: data instanceof FormData ? data : (data !== undefined && data !== null ? JSON.stringify(data) : undefined),
    });
  },
  put(path, data, options = {}) {
    return request(path, {
      ...options,
      method: 'PUT',
      body: data instanceof FormData ? data : (data !== undefined && data !== null ? JSON.stringify(data) : undefined),
    });
  },
  patch(path, data, options = {}) {
    return request(path, {
      ...options,
      method: 'PATCH',
      body: data instanceof FormData ? data : (data !== undefined && data !== null ? JSON.stringify(data) : undefined),
    });
  },
  delete(path, options = {}) {
    return request(path, {
      ...options,
      method: 'DELETE',
    });
  },
  get(path, options = {}) {
    return request(path, {
      ...options,
      method: 'GET',
    });
  },
};

export { flushFloorQueue };
