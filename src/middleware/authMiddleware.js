const jwt = require('jsonwebtoken');
const env = require('../config/env');
const AppError = require('../utils/AppError');
const userRepository = require('../repositories/userRepository');

function extractToken(req) {
  if (req.cookies && req.cookies[env.cookie.name]) {
    return { token: req.cookies[env.cookie.name], source: 'cookie' };
  }
  const authHeader = req.headers.authorization || '';
  if (authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) return { token, source: 'bearer' };
  }
  return { token: null, source: null };
}

async function authenticate(req, _res, next) {
  try {
    const { token, source } = extractToken(req);
    if (!token) {
      throw new AppError('Authentication required.', 401, 'UNAUTHORIZED');
    }
    if (!env.jwt.secret) {
      throw new AppError('Server authentication configuration incomplete.', 503, 'AUTH_CONFIG_ERROR');
    }
    const decoded = jwt.verify(token, env.jwt.secret);
    const user = await userRepository.findPublicById(decoded.sub);
    if (!user || !user.is_active) {
      throw new AppError('Account is unavailable or deactivated.', 401, 'UNAUTHORIZED');
    }
    req.user = user;
    req.authSource = source;
    return next();
  } catch (err) {
    if (err instanceof AppError) return next(err);
    return next(new AppError('Invalid or expired authentication session.', 401, 'INVALID_TOKEN'));
  }
}

async function optionalAuth(req, _res, next) {
  try {
    const { token, source } = extractToken(req);
    if (!token || !env.jwt.secret) return next();
    const decoded = jwt.verify(token, env.jwt.secret);
    const user = await userRepository.findPublicById(decoded.sub);
    if (user && user.is_active) {
      req.user = user;
      req.authSource = source;
    }
  } catch {
    // Ignore invalid optional tokens on public routes
  }
  return next();
}

function requireRole(...allowedRoles) {
  return (req, _res, next) => {
    if (!req.user) {
      return next(new AppError('Authentication required.', 401, 'UNAUTHORIZED'));
    }
    if (!allowedRoles.includes(req.user.role)) {
      return next(new AppError('Insufficient permissions for this resource.', 403, 'FORBIDDEN'));
    }
    return next();
  };
}

module.exports = {
  authenticate,
  optionalAuth,
  requireRole,
};
