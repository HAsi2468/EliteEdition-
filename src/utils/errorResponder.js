/**
 * Shared Controller Error Responder
 * Reuses centralized error normalization rules from middlewares/error.js so
 * controllers handling errors inline return consistent `{ success: false, code, error, message, requestId }`
 * payloads without duplicating Mongoose/Mongo sanitization logic.
 */
const httpStatus = require('http-status').default;
const logger = require('../config/logger');
const { getStandardErrorCode, sanitizeClientErrorMessage } = require('../middlewares/error');

/**
 * Normalizes any controller error into { statusCode, body } without mutating Express middleware flow.
 */
function normalizeControllerError(err, { fallbackStatus = httpStatus.INTERNAL_SERVER_ERROR, requestId = 'unknown', fallbackMessage } = {}) {
  let statusCode = err?.statusCode || err?.status || fallbackStatus;
  let code = err?.code;
  let rawMessage = err?.message || fallbackMessage || 'Internal Server Error';
  let fields = err?.fields;

  if (err?.name === 'ValidationError' && err.errors) {
    statusCode = 400;
    code = 'VALIDATION_FAILED';
    rawMessage = 'Please correct the highlighted fields.';
    fields = {};
    for (const [path, fieldErr] of Object.entries(err.errors)) {
      fields[path] = fieldErr.kind === 'enum'
        ? 'Choose a value from the list.'
        : fieldErr.kind === 'required'
          ? 'Required.'
          : 'Invalid value.';
    }
  } else if (err?.name === 'CastError') {
    statusCode = 400;
    code = 'INVALID_ID';
    rawMessage = `Invalid value for ${err.path || 'id'}.`;
    if (err.path) fields = { [err.path]: 'Invalid value.' };
  } else if (err?.code === 11000 || err?.code === '11000') {
    const keyValue = err.keyValue || {};
    const field = Object.keys(keyValue).find((k) => k !== 'companyId') || 'record';
    statusCode = 409;
    code = 'DUPLICATE';
    rawMessage = `This ${field} already exists.`;
    fields = { [field]: 'Already in use.' };
  }

  if (!Number.isInteger(statusCode) || statusCode < 100 || statusCode > 599) {
    statusCode = httpStatus.INTERNAL_SERVER_ERROR;
  }

  const errorCode = getStandardErrorCode(statusCode, typeof code === 'string' ? code : undefined);
  const safeMessage = sanitizeClientErrorMessage(statusCode, rawMessage);

  return {
    statusCode,
    body: {
      success: false,
      code: errorCode,
      error: safeMessage,
      message: safeMessage,
      ...(fields ? { fields } : {}),
      requestId,
    },
  };
}

/**
 * Logs structured controller error context and sends standardized HTTP error JSON.
 */
function sendError(req, res, err, { fallbackStatus = httpStatus.INTERNAL_SERVER_ERROR, context = 'controller', fallbackMessage } = {}) {
  const requestId = req?.id || req?.headers?.['x-request-id'] || 'unknown';
  const normalized = normalizeControllerError(err, { fallbackStatus, requestId, fallbackMessage });

  if (normalized.statusCode >= 500) {
    logger.error(`[${context}] ${err?.message || 'Internal Error'}`, {
      requestId,
      statusCode: normalized.statusCode,
      method: req?.method,
      path: req?.originalUrl,
      stack: err?.stack,
    });
  } else {
    logger.warn(`[${context}] ${err?.message || 'Client Warning'}`, {
      requestId,
      statusCode: normalized.statusCode,
      method: req?.method,
      path: req?.originalUrl,
    });
  }

  return res.status(normalized.statusCode).json(normalized.body);
}

module.exports = {
  normalizeControllerError,
  sendError,
};
