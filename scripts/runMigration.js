const fs = require('fs');
const path = require('path');
const env = require('../src/config/env');
const db = require('../src/config/db');

const PROTECTED_DATABASES = new Set(['orve_fashion', 'wizards_chess', 'food_delivery', 'defaultdb', 'mysql', 'sys', 'information_schema', 'performance_schema']);

async function runMigration() {
  console.log('\n=== AURELIA & CO. Isolated Database Migration ===');
  const dbName = env.db.database;

  if (!dbName || PROTECTED_DATABASES.has(dbName.toLowerCase())) {
    throw new Error(`Refusing to migrate into protected or invalid database "${dbName}". Set DB_NAME=jewellery_beauty_store.`);
  }

  const validation = env.validateDatabaseConfig(env);
  if (!validation.valid) {
    throw new Error(`Database config incomplete: ${validation.errors.join(' ')}`);
  }

  const bootstrapPool = db.createConfiguredPool({ includeDatabase: false });
  try {
    await bootstrapPool.query(
      `CREATE DATABASE IF NOT EXISTS \`${dbName}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
    );
    console.log(`Verified isolated database: ${dbName}`);
  } finally {
    await bootstrapPool.end();
  }

  const migrationsDir = path.resolve(__dirname, '../../database/migrations');
  const files = fs
    .readdirSync(migrationsDir)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  const pool = db.getPool();
  const conn = await pool.getConnection();
  try {
    await conn.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
        version VARCHAR(120) NOT NULL UNIQUE,
        applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    const [appliedRows] = await conn.query('SELECT version FROM schema_migrations');
    const appliedSet = new Set(appliedRows.map((r) => r.version));

    for (const file of files) {
      const version = path.basename(file, '.sql');
      if (appliedSet.has(version)) {
        console.log(`Skipping already applied migration: ${version}`);
        continue;
      }
      const sqlContent = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
      const statements = sqlContent
        .split(/;\s*(?:\r?\n|$)/)
        .map((s) =>
          s
            .split(/\r?\n/)
            .filter((line) => !line.trim().startsWith('--'))
            .join('\n')
            .trim()
        )
        .filter((s) => s.length > 0);

      for (const stmt of statements) {
        await conn.query(stmt);
      }
      await conn.execute('INSERT IGNORE INTO schema_migrations (version) VALUES (?)', [version]);
      console.log(`Applied migration: ${version}`);
    }
  } finally {
    conn.release();
    await pool.end().catch(() => {});
  }
}

runMigration().catch((err) => {
  console.error('Migration failed:', err.message);
  process.exitCode = 1;
});
