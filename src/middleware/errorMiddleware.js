const AppError = require('../utils/AppError');
const logger = require('../utils/logger');
const env = require('../config/env');

function notFoundHandler(req, res, next) {
  next(new AppError(`Route not found: ${req.method} ${req.originalUrl}`, 404, 'ROUTE_NOT_FOUND'));
}

function errorHandler(err, req, res, _next) {
  let statusCode = err.statusCode || 500;
  let code = err.code || 'INTERNAL_ERROR';
  let message = err.message || 'An unexpected error occurred.';
  let details = err.details;

  if (err.name === 'MulterError') {
    statusCode = 400;
    code = 'UPLOAD_ERROR';
    message = err.code === 'LIMIT_FILE_SIZE' ? 'Uploaded image exceeds maximum size limit (4MB).' : err.message;
  } else if (err.code === 'ER_DUP_ENTRY') {
    statusCode = 409;
    code = 'DUPLICATE_RESOURCE';
    message = 'A record with this unique identifier already exists.';
  } else if (
    [
      'DB_CA_CERT_NOT_FOUND',
      'DB_CA_CERT_MISSING',
      'DB_CA_CERT_INVALID',
      'DB_CONFIG_ERROR',
      'ECONNREFUSED',
      'ETIMEDOUT',
      'ENOTFOUND',
      'PROTOCOL_CONNECTION_LOST',
      'ER_ACCESS_DENIED_ERROR',
      'ER_BAD_DB_ERROR',
    ].includes(err.code)
  ) {
    statusCode = 503;
    code = err.code || 'DATABASE_UNAVAILABLE';
    message = 'Service temporarily unavailable due to a database connectivity issue. Please try again shortly.';
    details = undefined;
  } else if (!err.isOperational && env.isProd) {
    message = 'Internal server error.';
    details = undefined;
  }

  if (statusCode >= 500) {
    logger.error('Request failed', {
      code,
      statusCode,
      path: req.originalUrl,
      method: req.method,
      error: err.message,
    });
  }

  res.status(statusCode).json({
    success: false,
    code,
    message,
    ...(details ? { details } : {}),
  });
}

module.exports = {
  notFoundHandler,
  errorHandler,
};
