const crypto = require('crypto');
const env = require('../config/env');

function generateNumericOtp(digits = 6) {
  const min = 10 ** (digits - 1);
  const max = 10 ** digits;
  return String(crypto.randomInt(min, max));
}

function hashOtp(email, purpose, otp) {
  const normalized = `${String(email).trim().toLowerCase()}:${purpose}:${String(otp).trim()}`;
  return crypto.createHmac('sha256', env.otp.hmacSecret || 'fallback-otp-secret').update(normalized).digest('hex');
}

function constantTimeHexEqual(hexA, hexB) {
  if (!hexA || !hexB || hexA.length !== hexB.length) return false;
  return crypto.timingSafeEqual(Buffer.from(hexA, 'hex'), Buffer.from(hexB, 'hex'));
}

function generateSecureToken(bytes = 32) {
  return crypto.randomBytes(bytes).toString('hex');
}

function hashToken(rawToken) {
  return crypto.createHash('sha256').update(String(rawToken)).digest('hex');
}

module.exports = {
  generateNumericOtp,
  hashOtp,
  constantTimeHexEqual,
  generateSecureToken,
  hashToken,
};
