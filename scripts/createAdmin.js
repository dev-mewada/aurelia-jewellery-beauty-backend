const bcrypt = require('bcrypt');
const env = require('../src/config/env');
const db = require('../src/config/db');

async function createAdmin() {
  const email = (process.env.ADMIN_INIT_EMAIL || process.argv[2] || '').trim().toLowerCase();
  const password = (process.env.ADMIN_INIT_PASSWORD || process.argv[3] || '').trim();
  const fullName = (process.env.ADMIN_INIT_NAME || process.argv[4] || 'Atelier Administrator').trim();

  if (!email || !email.includes('@') || !password || password.length < 10) {
    console.error(
      'Usage: ADMIN_INIT_EMAIL=admin@domain.com ADMIN_INIT_PASSWORD=<min-10-chars> npm run create-admin'
    );
    console.error('Or: npm run create-admin -- admin@domain.com "<StrongPassword123!>" "Admin Name"');
    process.exitCode = 1;
    return;
  }

  const validation = env.validateDatabaseConfig(env);
  if (!validation.valid) {
    console.error('Database config invalid:', validation.errors.join(' '));
    process.exitCode = 1;
    return;
  }

  const passwordHash = await bcrypt.hash(password, 12);
  const existing = await db.query('SELECT id, role FROM users WHERE email = ? LIMIT 1', [email]);

  if (existing.length > 0) {
    await db.query(
      'UPDATE users SET full_name = ?, password_hash = ?, role = "admin", is_email_verified = 1, is_active = 1 WHERE id = ?',
      [fullName, passwordHash, existing[0].id]
    );
    console.log(`Promoted/updated existing user ${email} to verified admin.`);
  } else {
    await db.query(
      'INSERT INTO users (full_name, email, password_hash, role, is_email_verified, is_active) VALUES (?, ?, ?, "admin", 1, 1)',
      [fullName, email, passwordHash]
    );
    console.log(`Created verified admin account for ${email}.`);
  }
}

createAdmin()
  .catch((err) => {
    console.error('createAdmin failed:', err.message);
    process.exitCode = 1;
  })
  .finally(() => db.getPool().end().catch(() => {}));
