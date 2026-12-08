const mysql = require('mysql2/promise');
const env = require('./env');

let poolInitError = null;
let rawPool = null;

function createConfiguredPool({ includeDatabase = true } = {}) {
  const sslOptions = env.getDbSslOptions(env);
  const poolConfig = {
    host: env.db.host,
    port: env.db.port,
    user: env.db.user,
    password: env.db.password,
    ...(includeDatabase ? { database: env.db.database } : {}),
    waitForConnections: true,
    connectionLimit: Number(process.env.DB_CONNECTION_LIMIT || 15),
    maxIdle: 10,
    idleTimeout: 120000,
    queueLimit: 0,
    enableKeepAlive: true,
    keepAliveInitialDelay: 10000,
    connectTimeout: 10000,
    decimalNumbers: true,
    namedPlaceholders: false,
  };

  if (sslOptions) {
    poolConfig.ssl = sslOptions;
  }

  return mysql.createPool(poolConfig);
}

try {
  rawPool = createConfiguredPool({ includeDatabase: true });
} catch (err) {
  poolInitError = err;
}

function getPool() {
  if (poolInitError) throw poolInitError;
  if (!rawPool) {
    rawPool = createConfiguredPool({ includeDatabase: true });
  }
  return rawPool;
}

async function query(sql, params = []) {
  const activePool = getPool();
  const [rows] = await activePool.execute(sql, params);
  return rows;
}

async function withTransaction(callback) {
  const activePool = getPool();
  const connection = await activePool.getConnection();
  try {
    await connection.beginTransaction();
    const result = await callback(connection);
    await connection.commit();
    return result;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

async function testConnection() {
  const validation = env.validateDatabaseConfig(env);
  if (!validation.valid) {
    const err = new Error(validation.errors[0]);
    err.code = poolInitError?.code || 'DB_CONFIG_ERROR';
    throw err;
  }

  const activePool = getPool();
  const connection = await activePool.getConnection();
  try {
    await connection.ping();
    return true;
  } finally {
    connection.release();
  }
}

module.exports = {
  createConfiguredPool,
  getPool,
  query,
  withTransaction,
  testConnection,
};
