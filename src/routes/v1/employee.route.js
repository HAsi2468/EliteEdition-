const express = require('express');
const { requireAuth } = require('../../middlewares/auth.middleware');
const employeeController = require('../../controllers/employee.controller');

const router = express.Router();

// Self-service Staff Onboarding & PIN endpoints (available to all authenticated Users & Employees)
router.get('/me', requireAuth, employeeController.getMyOnboarding);
router.put('/me', requireAuth, employeeController.saveMyOnboarding);
router.post('/me/submit', requireAuth, employeeController.submitMyOnboarding);
router.post('/me/change-pin', requireAuth, employeeController.changeMyPin);

// Admin Staff Management & Review endpoints
router.post('/sync-users', requireAuth, employeeController.syncFromUsers);
router.get('/', requireAuth, employeeController.getEmployees);
router.post('/', requireAuth, employeeController.createEmployee);
router.get('/:id', requireAuth, employeeController.getEmployee);
router.put('/:id', requireAuth, employeeController.updateEmployee);
router.patch('/:id', requireAuth, employeeController.updateEmployee);
router.post('/:id/review', requireAuth, employeeController.reviewEmployeeOnboarding);
router.delete('/:id', requireAuth, employeeController.deleteEmployee);

module.exports = router;
