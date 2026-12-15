const express = require('express');
const { getDailyOperationsSummary } = require('../../controllers/digitalPrintDashboard.controller');
const {
  getMachineBoard,
  updateMachineStatus,
  reorderMachineQueue,
  getShiftChecklists,
  saveShiftChecklist,
} = require('../../controllers/printOperations.controller');

const router = express.Router();

router.get('/dashboard', getDailyOperationsSummary);
router.get('/machine-board', getMachineBoard);
router.patch('/machines/:machineName/status', updateMachineStatus);
router.patch('/queue/reorder', reorderMachineQueue);
router.get('/shift-checklists', getShiftChecklists);
router.post('/shift-checklists', saveShiftChecklist);

module.exports = router;
