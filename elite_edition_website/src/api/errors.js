/**
 * Standardized Frontend API Error & Network Failure Utilities
 * Preserves structured backend error codes, field-level validation maps,
 * request correlation IDs, and uniform user-facing error extraction.
 */

export class ApiClientError extends Error {
  constructor(message, {
    status = 500,
    code = 'API_ERROR',
    fields = null,
    requestId = null,
    isNetworkError = false,
    isCanceled = false,
    isTimeout = false,
    rawData = null,
  } = {}) {
    super(message || 'An unexpected error occurred.');
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code;
    this.fields = fields;
    this.requestId = requestId;
    this.isNetworkError = isNetworkError;
    this.isCanceled = isCanceled;
    this.isTimeout = isTimeout;
    this.isAuthError = status === 401 || status === 403;
    this.response = {
      status,
      data: rawData && typeof rawData === 'object' ? rawData : { message: this.message, code, fields, requestId },
    };
  }
}

export function isTransientNetworkError(err) {
  const msg = err?.message || '';
  return Boolean(
    err?.isNetworkError ||
    msg.includes('Failed to fetch') ||
    msg.includes('NetworkError') ||
    msg.includes('Load failed') ||
    msg.includes('offline') ||
    msg.includes('fetch failed') ||
    msg.includes('Network request failed')
  );
}

/**
 * Safely extracts a clean human-readable message from any Error, Axios error, or JSON object.
 */
export function extractErrorMessage(err, fallback = 'Something went wrong. Please try again.') {
  if (!err) return fallback;
  if (typeof err === 'string') return err.trim() || fallback;
  const backendMsg = err.response?.data?.message || err.response?.data?.error;
  if (typeof backendMsg === 'string' && backendMsg.trim()) return backendMsg.trim();
  if (typeof err.message === 'string' && err.message.trim()) return err.message.trim();
  return fallback;
}

/**
 * Parses an unsuccessful Fetch Response into a structured ApiClientError.
 */
export async function parseApiErrorResponse(response) {
  let errMsg = `Server returned status ${response.status}`;
  let code = response.status >= 500 ? 'INTERNAL_SERVER_ERROR' : 'API_ERROR';
  let fields = null;
  let requestId = null;
  let rawData = null;

  try {
    const contentType = response.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      const data = await response.json();
      rawData = data;
      const candidate = data.message || data.error || data.err;
      if (candidate) {
        errMsg = typeof candidate === 'object' ? JSON.stringify(candidate) : String(candidate);
      }
      if (data.code) code = String(data.code);
      if (data.fields && typeof data.fields === 'object') fields = data.fields;
      if (data.requestId) requestId = String(data.requestId);
    } else {
      const text = await response.text();
      if (text && text.length < 150) {
        errMsg = text.replace(/<[^>]*>/g, '').trim() || errMsg;
      }
    }
  } catch (_) {
    // Ignore parse errors on non-JSON bodies
  }

  return new ApiClientError(errMsg, {
    status: response.status,
    code,
    fields,
    requestId,
    rawData,
  });
}
