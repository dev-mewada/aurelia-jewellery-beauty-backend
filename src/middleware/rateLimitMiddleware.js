const rateLimit = require('express-rate-limit');
const env = require('../config/env');

function createLimiter({ windowMs, max, code, message }) {
  return rateLimit({
    windowMs,
    max: env.isTest ? Math.max(max * 10, 500) : max,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (_req, res) => {
      res.status(429).json({
        success: false,
        code,
        message,
      });
    },
  });
}

const apiLimiter = createLimiter({
  windowMs: 15 * 60 * 1000,
  max: 300,
  code: 'RATE_LIMIT_EXCEEDED',
  message: 'Too many requests. Please slow down and try again shortly.',
});

const authLimiter = createLimiter({
  windowMs: 15 * 60 * 1000,
  max: 25,
  code: 'AUTH_RATE_LIMITED',
  message: 'Too many authentication attempts. Please try again in 15 minutes.',
});

const otpLimiter = createLimiter({
  windowMs: 15 * 60 * 1000,
  max: 10,
  code: 'OTP_RATE_LIMITED',
  message: 'Too many OTP requests. Please wait before requesting another code.',
});

const aiLimiter = createLimiter({
  windowMs: 15 * 60 * 1000,
  max: 40,
  code: 'AI_RATE_LIMITED',
  message: 'AI assistant rate limit reached. Please try again in a few minutes.',
});

const voiceLimiter = createLimiter({
  windowMs: 15 * 60 * 1000,
  max: 60,
  code: 'VOICE_RATE_LIMITED',
  message: 'Voice concierge rate limit reached. Please try again shortly.',
});

module.exports = {
  apiLimiter,
  authLimiter,
  otpLimiter,
  aiLimiter,
  voiceLimiter,
};
