const crypto = require('crypto');
const env = require('../config/env');
const AppError = require('../utils/AppError');

const CSRF_COOKIE_NAME = 'aurelia_csrf_token';
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function issueCsrfToken(req, res) {
  const existing = req.cookies?.[CSRF_COOKIE_NAME];
  const token = existing || crypto.randomBytes(24).toString('hex');

  res.cookie(CSRF_COOKIE_NAME, token, {
    httpOnly: false,
    secure: env.cookie.secure,
    sameSite: env.cookie.sameSite,
    path: '/',
    maxAge: 24 * 60 * 60 * 1000,
  });

  return token;
}

function verifyCsrf(req, _res, next) {
  if (SAFE_METHODS.has(req.method)) return next();
  if (env.isTest) return next();

  const hasAuthCookie = Boolean(req.cookies?.[env.cookie.name]);
  const hasBearer = Boolean((req.headers.authorization || '').startsWith('Bearer '));
  if (!hasAuthCookie && hasBearer) return next();

  const cookieToken = req.cookies?.[CSRF_COOKIE_NAME];
  const headerToken = req.headers['x-csrf-token'];

  if (!hasAuthCookie) {
    // Unauthenticated endpoints (login/register/newsletter/ai guest) may still send CSRF if issued,
    // but only enforce strictly when session cookie exists or CSRF cookie was issued.
    if (!cookieToken) return next();
  }

  if (!cookieToken || !headerToken || typeof headerToken !== 'string') {
    return next(new AppError('CSRF validation failed. Refresh and try again.', 403, 'CSRF_INVALID'));
  }

  const a = Buffer.from(cookieToken);
  const b = Buffer.from(headerToken);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return next(new AppError('CSRF token mismatch.', 403, 'CSRF_INVALID'));
  }

  return next();
}

module.exports = {
  CSRF_COOKIE_NAME,
  issueCsrfToken,
  verifyCsrf,
};
