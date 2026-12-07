const dotenv = require('dotenv');
const fs = require('fs');
const path = require('path');

const backendRoot = path.resolve(__dirname, '../..');
dotenv.config({ path: path.join(backendRoot, '.env') });

const nodeEnv = process.env.NODE_ENV || 'development';

function parseBoolean(value, defaultValue) {
  if (value === undefined || value === null || value === '') return defaultValue;
  const normalized = String(value).trim().toLowerCase();
  if (['true', '1', 'yes'].includes(normalized)) return true;
  if (['false', '0', 'no'].includes(normalized)) return false;
  return defaultValue;
}

function resolveCaCertPath(rawPath) {
  const trimmed = (rawPath || '').trim();
  if (!trimmed) return '';
  if (path.isAbsolute(trimmed)) return trimmed;
  const normalized = trimmed.replace(/\\/g, '/').replace(/^\.\//, '');
  if (normalized.startsWith('backend/')) {
    return path.resolve(backendRoot, normalized.slice('backend/'.length));
  }
  return path.resolve(backendRoot, normalized);
}

const rawDbHost = (process.env.DB_HOST || '').trim();
const dbHost = rawDbHost || 'localhost';
const isLocalHost = dbHost === 'localhost' || dbHost === '127.0.0.1';
const dbSsl = parseBoolean(process.env.DB_SSL, !isLocalHost);
const resolvedCaCertPath = resolveCaCertPath(process.env.DB_CA_CERT_PATH || '');
const rawCaCertPem = (process.env.DB_CA_CERT_PEM || '').replace(/\\n/g, '\n').trim();
const rawCaCertBase64 = (process.env.DB_CA_CERT_BASE64 || '').trim();

const rawPort = process.env.PORT !== undefined ? Number(process.env.PORT) : 5000;
const rawDbPort = process.env.DB_PORT !== undefined ? Number(process.env.DB_PORT) : 3306;

const frontendUrl = (process.env.FRONTEND_URL || 'http://localhost:5173').trim().replace(/\/+$/, '');
const corsOriginsRaw = (process.env.CORS_ALLOWED_ORIGINS || frontendUrl)
  .split(',')
  .map((s) => s.trim().replace(/\/+$/, ''))
  .filter(Boolean);

const env = {
  nodeEnv,
  isProd: nodeEnv === 'production',
  isTest: nodeEnv === 'test',
  port: Number.isInteger(rawPort) && rawPort > 0 ? rawPort : 5000,
  frontendUrl,
  corsAllowedOrigins: Array.from(new Set([frontendUrl, ...corsOriginsRaw])),
  db: {
    host: dbHost,
    port: Number.isInteger(rawDbPort) && rawDbPort > 0 ? rawDbPort : 3306,
    user: (process.env.DB_USER || '').trim() || 'root',
    password: process.env.DB_PASSWORD || '',
    database: (process.env.DB_NAME || '').trim() || 'jewellery_beauty_store',
    ssl: dbSsl,
    caCertPath: resolvedCaCertPath,
    caCertPem: rawCaCertPem,
    caCertBase64: rawCaCertBase64,
    hasExplicitHost: Boolean(rawDbHost),
    hasExplicitUser: Boolean((process.env.DB_USER || '').trim()),
    hasExplicitDatabase: Boolean((process.env.DB_NAME || '').trim()),
    hasPassword: Boolean(process.env.DB_PASSWORD),
  },
  jwt: {
    secret:
      (process.env.JWT_SECRET || '').trim() ||
      (nodeEnv === 'test' ? 'aurelia_test_jwt_secret_key_for_vitest_only_123456' : ''),
    expiresIn: (process.env.JWT_EXPIRES_IN || '').trim() || '7d',
  },
  otp: {
    hmacSecret:
      (process.env.OTP_HMAC_SECRET || '').trim() ||
      (process.env.JWT_SECRET || '').trim() ||
      (nodeEnv === 'test' ? 'aurelia_test_otp_hmac_secret_for_vitest_only_123456' : ''),
    ttlMinutes: 5,
    maxAttempts: 5,
    resendCooldownSeconds: 60,
  },
  cookie: {
    name: 'aurelia_auth_token',
    secure: parseBoolean(process.env.COOKIE_SECURE, nodeEnv === 'production'),
    sameSite: (process.env.COOKIE_SAME_SITE || '').trim() || (nodeEnv === 'production' ? 'none' : 'lax'),
  },
  brevo: {
    apiKey: (process.env.BREVO_API_KEY || '').trim(),
    senderEmail: (process.env.BREVO_SENDER_EMAIL || '').trim(),
    senderName: (process.env.BREVO_SENDER_NAME || '').trim() || 'AURELIA & CO.',
    apiBaseUrl:
      (process.env.BREVO_API_BASE_URL || '').trim().replace(/\/+$/, '') ||
      'https://api.brevo.com/v3',
    timeoutMs: Number(process.env.BREVO_TIMEOUT_MS) || 10000,
  },
  ai: {
    provider: (process.env.AI_PROVIDER || 'none').trim().toLowerCase(),
    apiKey: (process.env.AI_API_KEY || '').trim(),
    textModel: (process.env.AI_TEXT_MODEL || 'gemini-2.5-flash').trim(),
    visionModel: (process.env.AI_VISION_MODEL || 'gemini-2.5-flash').trim(),
    maxTokens: Number(process.env.AI_MAX_TOKENS) || 700,
    timeoutMs: Number(process.env.AI_TIMEOUT_MS) || 15000,
    dailyRequestLimit: Number(process.env.AI_DAILY_REQUEST_LIMIT) || 250,
  },
  payment: {
    defaultMethod: (process.env.PAYMENT_DEFAULT_METHOD || 'COD').trim().toUpperCase(),
    razorpayKeyId: (process.env.RAZORPAY_KEY_ID || '').trim(),
    razorpayKeySecret: (process.env.RAZORPAY_KEY_SECRET || '').trim(),
  },
};

function validateBrevoConfig(config = env) {
  const errors = [];
  if (!config.brevo.apiKey || config.brevo.apiKey === 'your_brevo_v3_api_key_here') {
    errors.push('BREVO_API_KEY is not configured.');
  }
  if (
    !config.brevo.senderEmail ||
    !config.brevo.senderEmail.includes('@') ||
    config.brevo.senderEmail.includes('example.com')
  ) {
    errors.push('BREVO_SENDER_EMAIL must be set to a verified sender email.');
  }
  if (!config.brevo.senderName) {
    errors.push('BREVO_SENDER_NAME is not set.');
  }
  if (
    !config.brevo.apiBaseUrl ||
    (!config.brevo.apiBaseUrl.startsWith('https://') &&
      !config.brevo.apiBaseUrl.startsWith('http://'))
  ) {
    errors.push('BREVO_API_BASE_URL must be a valid HTTP(S) URL.');
  }
  return { valid: errors.length === 0, errors };
}

function resolveDbCaPem(config = env) {
  const inlinePem = (config.db.caCertPem || '').replace(/\\n/g, '\n').trim();
  if (inlinePem) {
    return inlinePem;
  }

  const base64Pem = (config.db.caCertBase64 || '').trim();
  if (base64Pem) {
    const decoded = Buffer.from(base64Pem, 'base64').toString('utf8').trim();
    if (decoded.includes('BEGIN CERTIFICATE')) {
      return decoded;
    }
    const err = new Error('DB_CA_CERT_BASE64 did not decode to a valid PEM certificate.');
    err.code = 'DB_CA_CERT_INVALID';
    throw err;
  }

  if (config.db.caCertPath && fs.existsSync(config.db.caCertPath)) {
    return fs.readFileSync(config.db.caCertPath, 'utf8');
  }

  const renderSecretFallbacks = ['/etc/secrets/ca.pem', '/etc/secrets/aiven-ca.pem'];
  for (const candidate of renderSecretFallbacks) {
    if (fs.existsSync(candidate)) {
      return fs.readFileSync(candidate, 'utf8');
    }
  }

  return null;
}

function validateDatabaseConfig(config = env) {
  const errors = [];
  if (!config.db.hasExplicitHost || config.db.host === 'your-mysql-service.aivencloud.com') {
    errors.push('DB_HOST is not configured.');
  }
  if (!Number.isInteger(Number(config.db.port)) || Number(config.db.port) <= 0) {
    errors.push('DB_PORT must be a valid positive port number.');
  }
  if (!config.db.hasExplicitUser) {
    errors.push('DB_USER is not configured.');
  }
  if (!config.db.hasExplicitDatabase) {
    errors.push('DB_NAME is not configured.');
  }
  if (!config.db.hasPassword && (config.db.ssl || !isLocalHost)) {
    errors.push('DB_PASSWORD is required for cloud/SSL MySQL connections.');
  }
  if (config.db.ssl) {
    try {
      const resolvedPem = resolveDbCaPem(config);
      if (!resolvedPem) {
        if (!config.db.caCertPath) {
          errors.push('DB_CA_CERT_PATH, DB_CA_CERT_PEM, or DB_CA_CERT_BASE64 is required when DB_SSL=true.');
        } else {
          errors.push(`Aiven CA certificate not found at ${config.db.caCertPath}.`);
        }
      }
    } catch (err) {
      errors.push(err.message);
    }
  }
  return { valid: errors.length === 0, errors };
}

function getDbSslOptions(config = env) {
  if (!config.db.ssl) return undefined;
  const resolvedPem = resolveDbCaPem(config);
  if (resolvedPem) {
    return {
      ca: resolvedPem,
      rejectUnauthorized: true,
      minVersion: 'TLSv1.2',
    };
  }
  if (!config.db.caCertPath) {
    const err = new Error('DB_CA_CERT_PATH, DB_CA_CERT_PEM, or DB_CA_CERT_BASE64 is required when DB_SSL=true.');
    err.code = 'DB_CA_CERT_MISSING';
    throw err;
  }
  const err = new Error(`CA certificate not found at "${config.db.caCertPath}".`);
  err.code = 'DB_CA_CERT_NOT_FOUND';
  throw err;
}

function validateAiConfig(config = env) {
  const validProviders = ['gemini', 'openai'];
  const enabled =
    validProviders.includes(config.ai.provider) && Boolean(config.ai.apiKey);
  return {
    configured: enabled,
    provider: enabled ? config.ai.provider : 'none',
    reason: enabled
      ? 'AI provider configured'
      : 'AI provider credentials are not configured on the backend.',
  };
}

module.exports = {
  ...env,
  validateDatabaseConfig,
  validateBrevoConfig,
  validateAiConfig,
  getDbSslOptions,
};
