const db = require('../config/db');

async function findByEmail(email) {
  const rows = await db.query(
    `SELECT id, full_name, email, phone, password_hash, role, is_email_verified, is_active,
            failed_login_attempts, locked_until, last_login_at, created_at, updated_at
     FROM users WHERE email = ? LIMIT 1`,
    [email]
  );
  return rows[0] || null;
}

async function findPublicById(id) {
  const rows = await db.query(
    `SELECT id, full_name, email, phone, role, is_email_verified, is_active, last_login_at, created_at
     FROM users WHERE id = ? LIMIT 1`,
    [id]
  );
  return rows[0] || null;
}

async function createUser({ fullName, email, phone, passwordHash }) {
  const result = await db.query(
    `INSERT INTO users (full_name, email, phone, password_hash, role, is_email_verified, is_active)
     VALUES (?, ?, ?, ?, 'customer', 0, 1)`,
    [fullName, email, phone || null, passwordHash]
  );
  return findPublicById(result.insertId);
}

async function updatePendingUser({ userId, fullName, phone, passwordHash }) {
  await db.query(
    `UPDATE users SET full_name = ?, phone = ?, password_hash = ? WHERE id = ? AND is_email_verified = 0`,
    [fullName, phone || null, passwordHash, userId]
  );
  return findPublicById(userId);
}

async function markEmailVerified(userId) {
  await db.query('UPDATE users SET is_email_verified = 1 WHERE id = ?', [userId]);
}

async function recordFailedLogin(userId, attempts, lockedUntil) {
  await db.query(
    'UPDATE users SET failed_login_attempts = ?, locked_until = ? WHERE id = ?',
    [attempts, lockedUntil, userId]
  );
}

async function recordSuccessfulLogin(userId) {
  await db.query(
    'UPDATE users SET failed_login_attempts = 0, locked_until = NULL, last_login_at = NOW() WHERE id = ?',
    [userId]
  );
}

async function updatePassword(userId, passwordHash) {
  await db.query(
    'UPDATE users SET password_hash = ?, failed_login_attempts = 0, locked_until = NULL WHERE id = ?',
    [passwordHash, userId]
  );
}

async function updateProfile(userId, { fullName, phone }) {
  await db.query('UPDATE users SET full_name = ?, phone = ? WHERE id = ?', [
    fullName,
    phone || null,
    userId,
  ]);
  return findPublicById(userId);
}

async function createOtpRecord({ userId, email, purpose, otpHash, expiresAt }) {
  await db.query(
    `UPDATE otp_verifications SET consumed_at = NOW()
     WHERE email = ? AND purpose = ? AND consumed_at IS NULL`,
    [email, purpose]
  );
  const result = await db.query(
    `INSERT INTO otp_verifications (user_id, email, purpose, otp_hash, attempts, max_attempts, expires_at, last_sent_at)
     VALUES (?, ?, ?, ?, 0, 5, ?, NOW())`,
    [userId || null, email, purpose, otpHash, expiresAt]
  );
  return result.insertId;
}

async function findLatestOtp(email, purpose) {
  const rows = await db.query(
    `SELECT id, user_id, email, purpose, otp_hash, attempts, max_attempts, expires_at, last_sent_at, consumed_at
     FROM otp_verifications
     WHERE email = ? AND purpose = ?
     ORDER BY id DESC LIMIT 1`,
    [email, purpose]
  );
  return rows[0] || null;
}

async function incrementOtpAttempts(otpId) {
  await db.query('UPDATE otp_verifications SET attempts = attempts + 1 WHERE id = ?', [otpId]);
}

async function consumeOtp(otpId) {
  await db.query('UPDATE otp_verifications SET consumed_at = NOW() WHERE id = ?', [otpId]);
}

async function listAddresses(userId) {
  return db.query(
    `SELECT id, label, recipient_name, phone, line1, line2, city, state, postal_code, country, is_default, created_at
     FROM user_addresses WHERE user_id = ? ORDER BY is_default DESC, id DESC`,
    [userId]
  );
}

async function findAddressById(userId, addressId) {
  const rows = await db.query(
    `SELECT id, user_id, label, recipient_name, phone, line1, line2, city, state, postal_code, country, is_default
     FROM user_addresses WHERE id = ? AND user_id = ? LIMIT 1`,
    [addressId, userId]
  );
  return rows[0] || null;
}

async function createAddress(userId, addr) {
  return db.withTransaction(async (conn) => {
    if (addr.isDefault) {
      await conn.execute('UPDATE user_addresses SET is_default = 0 WHERE user_id = ?', [userId]);
    }
    const [result] = await conn.execute(
      `INSERT INTO user_addresses (user_id, label, recipient_name, phone, line1, line2, city, state, postal_code, country, is_default)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        userId,
        addr.label,
        addr.recipientName,
        addr.phone,
        addr.line1,
        addr.line2 || null,
        addr.city,
        addr.state,
        addr.postalCode,
        addr.country || 'India',
        addr.isDefault ? 1 : 0,
      ]
    );
    const [rows] = await conn.execute('SELECT * FROM user_addresses WHERE id = ? LIMIT 1', [
      result.insertId,
    ]);
    return rows[0];
  });
}

async function updateAddress(userId, addressId, addr) {
  return db.withTransaction(async (conn) => {
    if (addr.isDefault) {
      await conn.execute('UPDATE user_addresses SET is_default = 0 WHERE user_id = ?', [userId]);
    }
    await conn.execute(
      `UPDATE user_addresses
       SET label = ?, recipient_name = ?, phone = ?, line1 = ?, line2 = ?, city = ?, state = ?, postal_code = ?, country = ?, is_default = ?
       WHERE id = ? AND user_id = ?`,
      [
        addr.label,
        addr.recipientName,
        addr.phone,
        addr.line1,
        addr.line2 || null,
        addr.city,
        addr.state,
        addr.postalCode,
        addr.country || 'India',
        addr.isDefault ? 1 : 0,
        addressId,
        userId,
      ]
    );
    const [rows] = await conn.execute(
      'SELECT * FROM user_addresses WHERE id = ? AND user_id = ? LIMIT 1',
      [addressId, userId]
    );
    return rows[0] || null;
  });
}

async function deleteAddress(userId, addressId) {
  const result = await db.query('DELETE FROM user_addresses WHERE id = ? AND user_id = ?', [
    addressId,
    userId,
  ]);
  return result.affectedRows > 0;
}

module.exports = {
  findByEmail,
  findPublicById,
  createUser,
  updatePendingUser,
  markEmailVerified,
  recordFailedLogin,
  recordSuccessfulLogin,
  updatePassword,
  updateProfile,
  createOtpRecord,
  findLatestOtp,
  incrementOtpAttempts,
  consumeOtp,
  listAddresses,
  findAddressById,
  createAddress,
  updateAddress,
  deleteAddress,
};
