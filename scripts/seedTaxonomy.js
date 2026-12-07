const fs = require('fs');
const path = require('path');
const env = require('../src/config/env');
const db = require('../src/config/db');

async function seedTaxonomy() {
  console.log('\n=== AURELIA & CO. Taxonomy Seed ===');
  console.log(`Target Database: ${env.db.database}`);

  const seedPath = path.resolve(__dirname, '../../database/seeds/001_seed_taxonomy.sql');
  const sqlContent = fs.readFileSync(seedPath, 'utf8');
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

  const pool = db.getPool();
  const conn = await pool.getConnection();
  try {
    for (const stmt of statements) {
      await conn.query(stmt);
    }
    console.log('Category taxonomy seeded idempotently.');
  } finally {
    conn.release();
    await pool.end().catch(() => {});
  }
}

seedTaxonomy().catch((err) => {
  console.error('Seed failed:', err.message);
  process.exitCode = 1;
});
