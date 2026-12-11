const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert');
const mongoose = require('mongoose');
const models = require('../db/models');
const { approvalInterceptor } = require('../middlewares/approvalInterceptor.middleware');

describe('DesignerTask Non-Admin Stage & Workflow Bypass in approvalInterceptor', () => {
  let originalFindOne;

  beforeEach(() => {
    if (models.CompanyApprovalPolicy) {
      originalFindOne = models.CompanyApprovalPolicy.findOne;
      models.CompanyApprovalPolicy.findOne = () => ({ lean: async () => null });
    }
  });

  afterEach(async () => {
    if (models.CompanyApprovalPolicy && originalFindOne) {
      models.CompanyApprovalPolicy.findOne = originalFindOne;
    }
    try { await mongoose.disconnect(); } catch (_) { }
  });

  it('allows non-admin designer PUT /v1/designer-tasks/:id/stage to pass through immediately', async () => {
    let nextCalled = false;
    const req = {
      method: 'PUT',
      originalUrl: '/v1/designer-tasks/67890abcdef1234567890abc/stage',
      url: '/v1/designer-tasks/67890abcdef1234567890abc/stage',
      params: { id: '67890abcdef1234567890abc' },
      headers: {},
      user: { _id: 'u1', name: 'Jay Designer', role: 'user' },
      body: {
        category: 'drow_design',
        statusType: 'DROW DESIGN STATUS',
        statusValue: 'Start Design',
        stage: 'Start Design',
      },
      query: {},
    };
    const res = {
      statusCode: 200,
      status(code) { this.statusCode = code; return this; },
      json(payload) { this.payload = payload; return this; },
    };

    await approvalInterceptor(req, res, () => { nextCalled = true; });
    assert.strictEqual(nextCalled, true);
    assert.strictEqual(res.statusCode, 200);
  });

  it('allows non-admin designer routine status/proof PUT /v1/designer-tasks/:id to pass through', async () => {
    let nextCalled = false;
    const req = {
      method: 'PUT',
      originalUrl: '/v1/designer-tasks/67890abcdef1234567890abc',
      url: '/v1/designer-tasks/67890abcdef1234567890abc',
      params: { id: '67890abcdef1234567890abc' },
      headers: {},
      user: { _id: 'u1', name: 'Jay Designer', role: 'designer' },
      body: {
        drowDesignStatus: 'Final Sample',
        newOutputImages: ['https://pub-66cb4aaa7dca442893dd7569e70ff7bd.r2.dev/designs/a.jpg'],
      },
      query: {},
    };
    const res = {
      statusCode: 200,
      status(code) { this.statusCode = code; return this; },
      json(payload) { this.payload = payload; return this; },
    };

    await approvalInterceptor(req, res, () => { nextCalled = true; });
    assert.strictEqual(nextCalled, true);
  });

  it('allows non-admin POST /v1/designer-tasks/:id/comments without requiring approval', async () => {
    let nextCalled = false;
    const req = {
      method: 'POST',
      originalUrl: '/v1/designer-tasks/67890abcdef1234567890abc/comments',
      url: '/v1/designer-tasks/67890abcdef1234567890abc/comments',
      params: { id: '67890abcdef1234567890abc' },
      headers: {},
      user: { _id: 'u1', name: 'Jay Designer', role: 'user' },
      body: { text: 'Updated shades' },
      query: {},
    };
    const res = {
      statusCode: 200,
      status(code) { this.statusCode = code; return this; },
      json(payload) { this.payload = payload; return this; },
    };

    await approvalInterceptor(req, res, () => { nextCalled = true; });
    assert.strictEqual(nextCalled, true);
  });
});
