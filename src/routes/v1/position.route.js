const express = require('express');
const httpStatus = require('http-status').default;
const { requireAuth } = require('../../middlewares/auth.middleware');
const ApiError = require('../../utils/ApiError');
const employeeService = require('../../services/employee.service');
const positionController = require('../../controllers/position.controller');

const router = express.Router();

const requireAdmin = (req, res, next) => {
  if (!employeeService.isAdminUser(req.user)) {
    return next(new ApiError(httpStatus.FORBIDDEN, 'Only Administrators can manage positions.'));
  }
  return next();
};

router.get('/', requireAuth, positionController.getPositions);
router.post('/', requireAuth, requireAdmin, positionController.createPosition);
router.put('/:id', requireAuth, requireAdmin, positionController.updatePosition);
router.patch('/:id', requireAuth, requireAdmin, positionController.updatePosition);
router.delete('/:id', requireAuth, requireAdmin, positionController.deletePosition);

module.exports = router;
