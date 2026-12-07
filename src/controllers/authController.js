const authService = require('../services/authService');
const userRepository = require('../repositories/userRepository');
const { issueCsrfToken } = require('../middleware/csrfMiddleware');
const { sendSuccess } = require('../utils/apiResponse');

async function getCsrfToken(req, res) {
  const csrfToken = issueCsrfToken(req, res);
  return sendSuccess(res, { message: 'CSRF token issued.', data: { csrfToken } });
}

async function register(req, res, next) {
  try {
    const result = await authService.register(req.body);
    return sendSuccess(res, {
      statusCode: 201,
      message: 'Registration initiated. Check your email for the 6-digit OTP verification code.',
      data: result,
    });
  } catch (err) {
    return next(err);
  }
}

async function verifyOtp(req, res, next) {
  try {
    const { user, token } = await authService.verifyRegistrationOtp(req.body);
    authService.setAuthCookie(res, token);
    const csrfToken = issueCsrfToken(req, res);
    return sendSuccess(res, {
      message: 'Email verified successfully.',
      data: { user, token, csrfToken },
    });
  } catch (err) {
    return next(err);
  }
}

async function resendOtp(req, res, next) {
  try {
    const result = await authService.resendOtp(req.body);
    return sendSuccess(res, {
      message: 'If your account is eligible, a fresh verification code has been sent.',
      data: result,
    });
  } catch (err) {
    return next(err);
  }
}

async function login(req, res, next) {
  try {
    const { user, token } = await authService.login(req.body);
    authService.setAuthCookie(res, token);
    const csrfToken = issueCsrfToken(req, res);
    return sendSuccess(res, {
      message: 'Logged in successfully.',
      data: { user, token, csrfToken },
    });
  } catch (err) {
    return next(err);
  }
}

async function logout(_req, res) {
  authService.clearAuthCookie(res);
  return sendSuccess(res, { message: 'Logged out successfully.' });
}

async function me(req, res) {
  return sendSuccess(res, {
    message: 'Authenticated user retrieved.',
    data: { user: req.user },
  });
}

async function updateProfile(req, res, next) {
  try {
    const updated = await userRepository.updateProfile(req.user.id, req.body);
    return sendSuccess(res, {
      message: 'Profile updated successfully.',
      data: { user: updated },
    });
  } catch (err) {
    return next(err);
  }
}

async function forgotPassword(req, res, next) {
  try {
    await authService.forgotPassword(req.body);
    return sendSuccess(res, {
      message: 'If an account matches this email, a password reset OTP has been sent.',
    });
  } catch (err) {
    return next(err);
  }
}

async function resetPassword(req, res, next) {
  try {
    await authService.resetPassword(req.body);
    return sendSuccess(res, {
      message: 'Password reset successfully. You may now log in with your new password.',
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  getCsrfToken,
  register,
  verifyOtp,
  resendOtp,
  login,
  logout,
  me,
  updateProfile,
  forgotPassword,
  resetPassword,
};
