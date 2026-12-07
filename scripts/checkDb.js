const env = require('../src/config/env');
const db = require('../src/config/db');

async function checkDb() {
  console.log('\n=== AURELIA & CO. Database Check ===');
  console.log(`Host     : ${env.db.host}:${env.db.port}`);
  console.log(`Database : ${env.db.database}`);
  console.log(`SSL      : ${env.db.ssl}`);

  const validation = env.validateDatabaseConfig(env);
  if (!validation.valid) {
    console.error('\nConfiguration Error(s):');
    validation.errors.forEach((e) => console.error(` - ${e}`));
    process.exitCode = 1;
    return;
  }

  try {
    await db.testConnection();
    const rows = await db.query('SELECT DATABASE() AS active_db, VERSION() AS mysql_version');
    console.log('\nStatus   : CONNECTED');
    console.log(`ActiveDB : ${rows[0]?.active_db}`);
    console.log(`Version  : ${rows[0]?.mysql_version}`);
  } catch (err) {
    console.error('\nStatus   : CONNECTION FAILED');
    console.error(`Code     : ${err.code || 'UNKNOWN'}`);
    console.error(`Message  : ${err.message}`);
    process.exitCode = 1;
  } finally {
    await db.getPool().end().catch(() => {});
  }
}

checkDb();
