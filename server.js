const env = require('./src/config/env');
const app = require('./src/app');
const logger = require('./src/utils/logger');
const db = require('./src/config/db');

const server = app.listen(env.port, () => {
  logger.info('AURELIA & CO. API server started', {
    port: env.port,
    env: env.nodeEnv,
    database: env.db.database,
    ssl: env.db.ssl,
  });
});

function shutdown(signal) {
  logger.info(`Received ${signal}, closing HTTP server and DB pool`);
  server.close(async () => {
    await db.getPool().end().catch(() => {});
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
