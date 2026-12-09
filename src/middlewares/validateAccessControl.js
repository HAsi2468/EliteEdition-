const httpStatus = require('http-status').default;
const { roles } = require('../config/roles');
const ApiError = require('../utils/ApiError');

function grantAccess(action, _resource) {
	return async (req, res, next) => {
		try {
			if (!req.user) {
				return res.status(httpStatus.UNAUTHORIZED).json({
					success: false,
					code: 'UNAUTHORIZED',
					message: 'Authentication required.'
				});
			}

			const role = String(req.user.role || '').toLowerCase();
			const isAdmin =
				role === 'admin' ||
				role === 'superadmin' ||
				role === 'super_admin' ||
				req.user.isMainAdmin === true ||
				req.user.isAdmin === true;

			if (isAdmin) {
				return next();
			}

			const userId = req.user._id || req.user.id || req.user.userId || null;
			const paramUserId = req.params && req.params.id ? req.params.id : null;
			const isOwnedUser = Boolean(userId && paramUserId && String(userId) === String(paramUserId));

			// Non-admins may only read their own user profile via /:id; all mutations/deletions require admin
			if (isOwnedUser && String(action || '').startsWith('read')) {
				return next();
			}

			return res.status(httpStatus.FORBIDDEN).json({
				success: false,
				code: 'FORBIDDEN',
				message: 'Forbidden: Administrative privileges required.'
			});
		} catch (error) {
			next(error);
		}
	};
}

module.exports = { grantAccess };
