const fs = require('fs');
const path = require('path');
const env = require('../src/config/env');
const db = require('../src/config/db');

const BACKUP_DIR = path.resolve(__dirname, '../../database/backups');

async function runBackup() {
  if (env.db.database !== 'jewellery_beauty_store') {
    throw new Error(`Safety abort: expected database jewellery_beauty_store, got ${env.db.database}`);
  }

  const dbValidation = env.validateDatabaseConfig();
  if (!dbValidation.valid) {
    throw new Error(`Database configuration invalid: ${dbValidation.errors.join(' ')}`);
  }

  const tableRows = await db.query('SHOW TABLES');
  const tables = tableRows.map((row) => Object.values(row)[0]).filter(Boolean);

  if (tables.length === 0) {
    console.log(
      JSON.stringify(
        {
          status: 'skipped_empty_schema',
          database: env.db.database,
          tables: 0,
          message: 'Database has 0 tables; no backup artifact written.',
        },
        null,
        2
      )
    );
    await db.getPool().end();
    return { status: 'skipped_empty_schema', tables: 0, backupPath: null };
  }

  fs.mkdirSync(BACKUP_DIR, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupPath = path.join(BACKUP_DIR, `backup-${env.db.database}-${stamp}.json`);

  const snapshot = {
    createdAt: new Date().toISOString(),
    database: env.db.database,
    tables: {},
  };

  for (const table of tables) {
    const createRows = await db.query(`SHOW CREATE TABLE \`${table}\``);
    const countRows = await db.query(`SELECT COUNT(*) AS count FROM \`${table}\``);
    const rows = await db.query(`SELECT * FROM \`${table}\``);
    snapshot.tables[table] = {
      rowCount: Number(countRows[0]?.count || 0),
      createSql: createRows[0]?.['Create Table'] || null,
      rows,
    };
  }

  fs.writeFileSync(backupPath, JSON.stringify(snapshot, null, 2));
  console.log(
    JSON.stringify(
      {
        status: 'backed_up',
        database: env.db.database,
        tableCount: tables.length,
        backupPath,
      },
      null,
      2
    )
  );
  await db.getPool().end();
  return { status: 'backed_up', tableCount: tables.length, backupPath };
}

if (require.main === module) {
  runBackup().catch(async (err) => {
    console.error('Backup error:', err.message);
    try {
      await db.getPool().end();
    } catch {
      // ignore close failure
    }
    process.exit(1);
  });
}

module.exports = { runBackup };
