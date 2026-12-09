const httpStatus = require('http-status').default;
const catchAsync = require('../utils/catchAsync');
const employeeService = require('../services/employee.service');

const getPositions = catchAsync(async (req, res) => {
  const includeInactive = req.query.includeInactive === 'true' && employeeService.isAdminUser(req.user);
  const positions = await employeeService.listPositions({ includeInactive });
  res.status(httpStatus.OK).send({ success: true, data: positions });
});

const createPosition = catchAsync(async (req, res) => {
  const position = await employeeService.createPosition(req.body, req.user);
  res.status(httpStatus.CREATED).send({ success: true, data: position });
});

const updatePosition = catchAsync(async (req, res) => {
  const position = await employeeService.updatePosition(req.params.id, req.body);
  res.status(httpStatus.OK).send({ success: true, data: position });
});

const deletePosition = catchAsync(async (req, res) => {
  const result = await employeeService.deletePosition(req.params.id);
  res.status(httpStatus.OK).send({ success: true, ...result });
});

module.exports = {
  getPositions,
  createPosition,
  updatePosition,
  deletePosition,
};
