const httpStatus = require('http-status').default;
const userService = require('./user.service');
const ApiError = require('../utils/ApiError');
const { decryptData } = require('../utils/auth');

async function loginUserWithEmailAndPassword(req) {
	const { email, password } = req.body;
	const user = await userService.getUserByEmail(email ? String(email).trim() : '');
    if (!user) {
        // Early exit if the user does not exist
        throw new ApiError(
            httpStatus.UNAUTHORIZED,
            'Invalid email or password'
        );
    }
    const isPasswordMatch = await decryptData(password, user.password);

    if (!isPasswordMatch) {
		throw new ApiError(
			httpStatus.UNAUTHORIZED,
			'Invalid email or password'
		);
	}

    if (user.status === 'Inactive' || user.isActive === false) {
		throw new ApiError(
			httpStatus.FORBIDDEN,
			'Your account is inactive. Please contact an administrator.'
		);
	}

	delete user.password;

	return user;
}

module.exports = {
	loginUserWithEmailAndPassword,
};
