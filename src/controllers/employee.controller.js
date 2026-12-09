const httpStatus = require('http-status').default;
const catchAsync = require('../utils/catchAsync');
const ApiError = require('../utils/ApiError');
const employeeService = require('../services/employee.service');
const { invalidateCachedUser } = require('../middlewares/auth.middleware');

function ensureAdmin(req) {
  if (!employeeService.isAdminUser(req.user)) {
    throw new ApiError(httpStatus.FORBIDDEN, 'Only Administrators can manage staff records.');
  }
}

const getEmployees = catchAsync(async (req, res) => {
  ensureAdmin(req);
  const result = await employeeService.listEmployees(req.query);
  res.status(httpStatus.OK).send({ success: true, data: result.rows, summary: result.summary });
});

const getEmployee = catchAsync(async (req, res) => {
  ensureAdmin(req);
  const employee = await employeeService.getEmployeeById(req.params.id);
  res.status(httpStatus.OK).send({ success: true, data: employee });
});

const createEmployee = catchAsync(async (req, res) => {
  ensureAdmin(req);
  const employee = await employeeService.createEmployeeByAdmin(req.body, req.user);
  res.status(httpStatus.CREATED).send({ success: true, data: employee });
});

const updateEmployee = catchAsync(async (req, res) => {
  ensureAdmin(req);
  const employee = await employeeService.updateEmployeeByAdmin(req.params.id, req.body, req.user);
  invalidateCachedUser(req.params.id);
  if (employee?.userId?._id || employee?.userId) {
    invalidateCachedUser(String(employee.userId._id || employee.userId));
  }
  res.status(httpStatus.OK).send({ success: true, data: employee });
});

function invalidateActorCaches(req, employee) {
  if (req?.user?.id || req?.user?._id) invalidateCachedUser(String(req.user.id || req.user._id));
  if (employee?._id || employee?.id) invalidateCachedUser(String(employee._id || employee.id));
  if (employee?.userId?._id || employee?.userId) invalidateCachedUser(String(employee.userId._id || employee.userId));
}

const reviewEmployeeOnboarding = catchAsync(async (req, res) => {
  ensureAdmin(req);
  const employee = await employeeService.reviewEmployeeOnboarding(req.params.id, req.body, req.user);
  invalidateActorCaches(null, employee);
  res.status(httpStatus.OK).send({ success: true, data: employee });
});

const deleteEmployee = catchAsync(async (req, res) => {
  ensureAdmin(req);
  const existing = await employeeService.getEmployeeById(req.params.id).catch(() => null);
  const result = await employeeService.deleteEmployee(req.params.id, req.user);
  invalidateCachedUser(req.params.id);
  if (existing) invalidateActorCaches(null, existing);
  res.status(httpStatus.OK).send(result);
});

const syncFromUsers = catchAsync(async (req, res) => {
  ensureAdmin(req);
  const result = await employeeService.syncExistingUsersToEmployees(req.user);
  res.status(httpStatus.OK).send({ success: true, ...result });
});

const getMyOnboarding = catchAsync(async (req, res) => {
  const result = await employeeService.getMyOnboardingProfile(req.user);
  res.status(httpStatus.OK).send({ success: true, ...result });
});

const saveMyOnboarding = catchAsync(async (req, res) => {
  const employee = await employeeService.saveOrSubmitMyOnboarding(req.user, req.body, { submit: false });
  invalidateActorCaches(req, employee);
  res.status(httpStatus.OK).send({ success: true, data: employee });
});

const submitMyOnboarding = catchAsync(async (req, res) => {
  const employee = await employeeService.saveOrSubmitMyOnboarding(req.user, req.body, { submit: true });
  invalidateActorCaches(req, employee);
  res.status(httpStatus.OK).send({ success: true, data: employee });
});

const changeMyPin = catchAsync(async (req, res) => {
  const result = await employeeService.changeMyPin(req.user, req.body);
  invalidateActorCaches(req, null);
  res.status(httpStatus.OK).send(result);
});

module.exports = {
  getEmployees,
  getEmployee,
  createEmployee,
  updateEmployee,
  reviewEmployeeOnboarding,
  deleteEmployee,
  syncFromUsers,
  getMyOnboarding,
  saveMyOnboarding,
  submitMyOnboarding,
  changeMyPin,
};
