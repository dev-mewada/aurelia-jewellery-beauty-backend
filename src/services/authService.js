const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const env = require('../config/env');
const AppError = require('../utils/AppError');
const cryptoUtils = require('../utils/cryptoUtils');
const userRepository = require('../repositories/userRepository');
const emailService = require('../emails/emailService');
const emailTemplates = require('../emails/emailTemplates');

const BCRYPT_ROUNDS = 12;
const MAX_LOGIN_FAILURES = 5;
const LOGIN_LOCK_MINUTES = 15;

function signJwt(user) {
  if (!env.jwt.secret) {
    throw new AppError('JWT_SECRET is not configured on the server.', 503, 'AUTH_CONFIG_ERROR');
  }
  return jwt.sign(
    {
      sub: String(user.id),
      role: user.role,
    },
    env.jwt.secret,
    { expiresIn: env.jwt.expiresIn }
  );
}

function setAuthCookie(res, token) {
  res.cookie(env.cookie.name, token, {
    httpOnly: true,
    secure: env.cookie.secure,
    sameSite: env.cookie.sameSite,
    path: '/',
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
}

function clearAuthCookie(res) {
  res.clearCookie(env.cookie.name, {
    httpOnly: true,
    secure: env.cookie.secure,
    sameSite: env.cookie.sameSite,
    path: '/',
  });
}

async function issueAndDispatchOtp({ user, email, purpose }) {
  const latest = await userRepository.findLatestOtp(email, purpose);
  if (latest && !latest.consumed_at) {
    const elapsedSeconds = (Date.now() - new Date(latest.last_sent_at).getTime()) / 1000;
    if (elapsedSeconds < env.otp.resendCooldownSeconds) {
      const waitSeconds = Math.ceil(env.otp.resendCooldownSeconds - elapsedSeconds);
      throw new AppError(
        `Please wait ${waitSeconds}s before requesting a new verification code.`,
        429,
        'OTP_COOLDOWN'
      );
    }
  }

  const otp = cryptoUtils.generateNumericOtp(6);
  const otpHash = cryptoUtils.hashOtp(email, purpose, otp);
  const expiresAt = new Date(Date.now() + env.otp.ttlMinutes * 60 * 1000);

  const otpId = await userRepository.createOtpRecord({
    userId: user ? user.id : null,
    email,
    purpose,
    otpHash,
    expiresAt,
  });

  const mail = emailTemplates.otpVerificationEmail({
    name: user?.full_name || 'Client',
    otp,
    purpose,
  });

  try {
    await emailService.sendMail({
      to: email,
      toName: user?.full_name || '',
      subject: mail.subject,
      html: mail.html,
      text: mail.text,
    });
  } catch (err) {
    await userRepository.consumeOtp(otpId).catch(() => {});
    throw err;
  }
}

async function register({ fullName, email, phone, password }) {
  const existing = await userRepository.findByEmail(email);
  if (existing && existing.is_email_verified) {
    throw new AppError('An account with this email already exists.', 409, 'EMAIL_EXISTS');
  }

  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
  const user = existing
    ? await userRepository.updatePendingUser({ userId: existing.id, fullName, phone, passwordHash })
    : await userRepository.createUser({ fullName, email, phone, passwordHash });

  await issueAndDispatchOtp({ user, email, purpose: 'register' });

  return {
    email: user.email,
    requiresVerification: true,
    expiresInMinutes: env.otp.ttlMinutes,
  };
}

async function verifyOtpAndConsume({ email, otp, purpose }) {
  const record = await userRepository.findLatestOtp(email, purpose);
  if (!record || record.consumed_at) {
    throw new AppError('Invalid or expired verification code.', 400, 'OTP_INVALID');
  }
  if (new Date(record.expires_at).getTime() < Date.now()) {
    throw new AppError('Verification code has expired. Please request a new code.', 400, 'OTP_EXPIRED');
  }
  if (Number(record.attempts) >= Number(record.max_attempts || env.otp.maxAttempts)) {
    throw new AppError(
      'Maximum verification attempts exceeded. Please request a new code.',
      429,
      'OTP_MAX_ATTEMPTS'
    );
  }

  const candidateHash = cryptoUtils.hashOtp(email, purpose, otp);
  const isMatch = cryptoUtils.constantTimeHexEqual(record.otp_hash, candidateHash);
  if (!isMatch) {
    await userRepository.incrementOtpAttempts(record.id);
    const remaining = Math.max(0, Number(record.max_attempts || 5) - Number(record.attempts) - 1);
    throw new AppError(
      `Incorrect verification code. ${remaining} attempt(s) remaining.`,
      400,
      'OTP_MISMATCH'
    );
  }

  await userRepository.consumeOtp(record.id);
  return record;
}

async function verifyRegistrationOtp({ email, otp }) {
  const user = await userRepository.findByEmail(email);
  if (!user) {
    throw new AppError('Invalid or expired verification code.', 400, 'OTP_INVALID');
  }
  if (user.is_email_verified) {
    throw new AppError('Email is already verified. Please log in.', 400, 'ALREADY_VERIFIED');
  }

  await verifyOtpAndConsume({ email, otp, purpose: 'register' });
  await userRepository.markEmailVerified(user.id);
  const publicUser = await userRepository.findPublicById(user.id);
  const token = signJwt(publicUser);
  return { user: publicUser, token };
}

async function resendOtp({ email, purpose }) {
  const user = await userRepository.findByEmail(email);
  if (!user) {
    // Non-enumerating safe response
    return { sent: true };
  }
  if (purpose === 'register' && user.is_email_verified) {
    throw new AppError('This account is already verified.', 400, 'ALREADY_VERIFIED');
  }
  if (!user.is_active) {
    return { sent: true };
  }

  await issueAndDispatchOtp({ user, email, purpose });
  return { sent: true, cooldownSeconds: env.otp.resendCooldownSeconds };
}

async function login({ email, password }) {
  const user = await userRepository.findByEmail(email);
  if (!user) {
    throw new AppError('Invalid email or password.', 401, 'INVALID_CREDENTIALS');
  }

  if (user.locked_until && new Date(user.locked_until).getTime() > Date.now()) {
    throw new AppError(
      'Account temporarily locked due to repeated failed attempts. Please try again later.',
      423,
      'ACCOUNT_LOCKED'
    );
  }

  const validPassword = await bcrypt.compare(password, user.password_hash);
  if (!validPassword) {
    const nextAttempts = Number(user.failed_login_attempts || 0) + 1;
    const lockUntil =
      nextAttempts >= MAX_LOGIN_FAILURES
        ? new Date(Date.now() + LOGIN_LOCK_MINUTES * 60 * 1000)
        : null;
    await userRepository.recordFailedLogin(user.id, nextAttempts, lockUntil);
    throw new AppError('Invalid email or password.', 401, 'INVALID_CREDENTIALS');
  }

  if (!user.is_active) {
    throw new AppError('Your account has been deactivated.', 403, 'ACCOUNT_DEACTIVATED');
  }

  if (!user.is_email_verified) {
    throw new AppError(
      'Please verify your email address with the 6-digit OTP before logging in.',
      403,
      'EMAIL_NOT_VERIFIED'
    );
  }

  await userRepository.recordSuccessfulLogin(user.id);
  const publicUser = await userRepository.findPublicById(user.id);
  const token = signJwt(publicUser);
  return { user: publicUser, token };
}

async function forgotPassword({ email }) {
  const user = await userRepository.findByEmail(email);
  if (!user || !user.is_active || !user.is_email_verified) {
    return { sent: true };
  }
  await issueAndDispatchOtp({ user, email, purpose: 'forgot_password' });
  return { sent: true };
}

async function resetPassword({ email, otp, newPassword }) {
  const user = await userRepository.findByEmail(email);
  if (!user || !user.is_active) {
    throw new AppError('Invalid or expired reset code.', 400, 'OTP_INVALID');
  }

  await verifyOtpAndConsume({ email, otp, purpose: 'forgot_password' });
  const passwordHash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
  await userRepository.updatePassword(user.id, passwordHash);

  if (emailService.isEmailConfigured()) {
    const mail = emailTemplates.passwordResetConfirmationEmail({ name: user.full_name });
    await emailService
      .sendMail({
        to: user.email,
        toName: user.full_name,
        subject: mail.subject,
        html: mail.html,
        text: mail.text,
      })
      .catch(() => {});
  }

  return { reset: true };
}

module.exports = {
  signJwt,
  setAuthCookie,
  clearAuthCookie,
  register,
  verifyRegistrationOtp,
  resendOtp,
  login,
  forgotPassword,
  resetPassword,
};
