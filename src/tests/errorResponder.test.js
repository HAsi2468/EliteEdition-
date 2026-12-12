const test = require('node:test');
const assert = require('node:assert/strict');

// Ensure minimal test env vars if config.js is loaded alongside errorResponder
process.env.NODE_ENV = process.env.NODE_ENV || 'test';
process.env.MONGODB_URL = process.env.MONGODB_URL || 'mongodb://127.0.0.1:27017/elite-test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-key';

const { normalizeControllerError, sendError } = require('../utils/errorResponder');
const ApiError = require('../utils/ApiError');

test('normalizeControllerError maps Mongoose ValidationError to 400 with field errors', () => {
  const validationErr = {
    name: 'ValidationError',
    errors: {
      designName: { kind: 'required' },
      status: { kind: 'enum' },
    },
  };
  const result = normalizeControllerError(validationErr, { requestId: 'req-1' });
  assert.equal(result.statusCode, 400);
  assert.equal(result.body.success, false);
  assert.equal(result.body.code, 'VALIDATION_FAILED');
  assert.equal(result.body.requestId, 'req-1');
  assert.deepEqual(result.body.fields, {
    designName: 'Required.',
    status: 'Choose a value from the list.',
  });
});

test('normalizeControllerError maps duplicate key (11000) to 409 CONFLICT/DUPLICATE', () => {
  const dupErr = { code: 11000, keyValue: { skuCode: 'SKU-1' } };
  const result = normalizeControllerError(dupErr, { requestId: 'req-2' });
  assert.equal(result.statusCode, 409);
  assert.equal(result.body.code, 'DUPLICATE');
  assert.match(result.body.message, /skuCode/);
});

test('sendError preserves ApiError statusCode and writes uniform JSON payload', () => {
  let capturedStatus = null;
  let capturedJson = null;
  const mockReq = { id: 'req-99', method: 'POST', originalUrl: '/v1/test' };
  const mockRes = {
    status(s) {
      capturedStatus = s;
      return this;
    },
    json(payload) {
      capturedJson = payload;
      return payload;
    },
  };

  sendError(mockReq, mockRes, new ApiError(404, 'Record not found'), { context: 'unitTest' });
  assert.equal(capturedStatus, 404);
  assert.equal(capturedJson.success, false);
  assert.equal(capturedJson.code, 'NOT_FOUND');
  assert.equal(capturedJson.error, 'Record not found');
  assert.equal(capturedJson.message, 'Record not found');
  assert.equal(capturedJson.requestId, 'req-99');
});
