/**
 * Print Configuration Controller
 * Thin HTTP transport adapter delegating domain defaults, validation, caching,
 * and persistence to printConfig.service.
 */
const httpStatus = require('http-status').default;
const logger = require('../config/logger');
const { sendError } = require('../utils/errorResponder');
const printConfigService = require('../services/printConfig.service');

const getPrintConfig = async (req, res) => {
  try {
    const result = await printConfigService.getEnrichedPrintConfig();
    return res.status(httpStatus.OK).send(result);
  } catch (error) {
    return sendError(req, res, error, {
      context: 'printConfig.getPrintConfig',
      fallbackMessage: 'Error fetching config',
    });
  }
};

const updatePrintConfig = async (req, res) => {
  try {
    const config = await printConfigService.updatePrintConfigField(req.body || {});
    return res.status(httpStatus.OK).send(config);
  } catch (error) {
    return sendError(req, res, error, {
      context: 'printConfig.updatePrintConfig',
      fallbackMessage: 'Error updating config',
    });
  }
};

const getSystemLockStatus = async (req, res) => {
  try {
    const payload = await printConfigService.getSystemLockStatus();
    return res.status(httpStatus.OK).json(payload);
  } catch (error) {
    return sendError(req, res, error, {
      context: 'printConfig.getSystemLockStatus',
      fallbackMessage: 'Error checking system lock',
    });
  }
};

const setSystemLockStatus = async (req, res) => {
  try {
    const { isSystemLocked, message } = req.body || {};
    const updatedBy = req.user?.name || req.user?.username || '';
    const payload = await printConfigService.updateSystemLockStatus({
      isSystemLocked,
      message,
      updatedBy,
    });

    const io = req.app.get('io') || req.app.get('socketio') || global.io;
    if (io) {
      io.emit('system:lock_status', payload);
      logger.info(`[SystemLock] Broadcasted system:lock_status to all clients: isSystemLocked=${payload.isSystemLocked}`);
    }

    return res.status(httpStatus.OK).json({
      success: true,
      ...payload,
    });
  } catch (error) {
    return sendError(req, res, error, {
      context: 'printConfig.setSystemLockStatus',
      fallbackMessage: 'Failed to update system lock status',
    });
  }
};

module.exports = {
  getPrintConfig,
  updatePrintConfig,
  getSystemLockStatus,
  setSystemLockStatus,
};
