const AppError = require('./AppError');

function parsePositiveInt(rawValue, fieldName = 'id') {
  const num = Number(rawValue);
  if (!Number.isInteger(num) || num <= 0) {
    throw new AppError(`Invalid ${fieldName} parameter.`, 400, 'INVALID_ID');
  }
  return num;
}

module.exports = { parsePositiveInt };
