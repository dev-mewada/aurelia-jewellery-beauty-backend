const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const cookieParser = require('cookie-parser');

const env = require('./config/env');
const brand = require('./config/brand');
const db = require('./config/db');
const emailService = require('./emails/emailService');
const aiProvider = require('./ai/aiProvider');
const { apiLimiter } = require('./middleware/rateLimitMiddleware');
const { verifyCsrf } = require('./middleware/csrfMiddleware');
const { notFoundHandler, errorHandler } = require('./middleware/errorMiddleware');

const authRoutes = require('./routes/authRoutes');
const catalogRoutes = require('./routes/catalogRoutes');
const shoppingRoutes = require('./routes/shoppingRoutes');
const adminRoutes = require('./routes/adminRoutes');
const aiRoutes = require('./routes/aiRoutes');
const voiceAssistantRoutes = require('./routes/voiceAssistantRoutes');

const app = express();

app.set('trust proxy', 1);

app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  })
);

app.use(
  cors({
    origin(origin, callback) {
      if (!origin) return callback(null, true);
      const normalized = origin.replace(/\/+$/, '');
      if (env.corsAllowedOrigins.includes(normalized)) {
        return callback(null, true);
      }
      return callback(new Error('Origin not permitted by CORS policy'));
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-CSRF-Token'],
  })
);

app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: false }));
app.use(cookieParser());

app.use('/api', apiLimiter);
app.use('/api', verifyCsrf);

function noStorePrivate(_req, res, next) {
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  next();
}

app.get('/api/health', async (_req, res) => {
  let dbStatus = 'disconnected';
  let dbCode = null;
  try {
    await db.testConnection();
    dbStatus = 'connected';
  } catch (err) {
    dbCode = err.code || 'DATABASE_UNAVAILABLE';
  }

  const healthy = dbStatus === 'connected';
  res.status(healthy ? 200 : 503).json({
    success: healthy,
    status: healthy ? 'ok' : 'degraded',
    service: 'aurelia-jewellery-beauty-api',
    brand: brand.name,
    database: {
      status: dbStatus,
      name: env.db.database,
      ssl: env.db.ssl,
      ...(dbCode ? { code: dbCode } : {}),
    },
    services: {
      emailConfigured: emailService.isEmailConfigured(),
      ai: aiProvider.getAiStatus(),
    },
    timestamp: new Date().toISOString(),
  });
});

app.get('/api/health/db', async (_req, res) => {
  try {
    await db.testConnection();
    return res.json({
      success: true,
      database: env.db.database,
      status: 'connected',
      ssl: env.db.ssl,
    });
  } catch (err) {
    return res.status(503).json({
      success: false,
      database: env.db.database,
      status: 'disconnected',
      code: err.code || 'DATABASE_UNAVAILABLE',
      message: 'Database connection check failed.',
    });
  }
});

app.use('/api/auth', noStorePrivate, authRoutes);
app.use('/api/admin', noStorePrivate, adminRoutes);
app.use('/api/ai', aiRoutes);
app.use('/api/voice-assistant', noStorePrivate, voiceAssistantRoutes);
app.use('/api', catalogRoutes);
app.use('/api', noStorePrivate, shoppingRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

module.exports = app;
