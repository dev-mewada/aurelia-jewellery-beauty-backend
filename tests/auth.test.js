import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'aurelia_test_jwt_secret_key_for_vitest_only_123456';
process.env.OTP_HMAC_SECRET = 'aurelia_test_otp_hmac_secret_for_vitest_only_123456';

const app = require('../src/app');
const db = require('../src/config/db');
const emailService = require('../src/emails/emailService');
const userRepository = require('../src/repositories/userRepository');
const cryptoUtils = require('../src/utils/cryptoUtils');

describe('Security & Auth API Suites', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('GET /api/health reports degraded 503 cleanly when DB is unavailable', async () => {
    vi.spyOn(db, 'testConnection').mockRejectedValue(Object.assign(new Error('No DB'), { code: 'DB_CONFIG_ERROR' }));
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(503);
    expect(res.body.success).toBe(false);
    expect(res.body.database.status).toBe('disconnected');
  });

  it('GET /api/health returns 200 ok when DB connects', async () => {
    vi.spyOn(db, 'testConnection').mockResolvedValue(true);
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.database.name).toBe('jewellery_beauty_store');
  });

  it('POST /api/auth/register enforces strong passwords and dispatches hashed OTP without leaking OTP', async () => {
    const weak = await request(app).post('/api/auth/register').send({
      fullName: 'Aria Kapoor',
      email: 'aria@example.com',
      password: 'weak',
    });
    expect(weak.status).toBe(400);
    expect(weak.body.code).toBe('VALIDATION_ERROR');

    vi.spyOn(userRepository, 'findByEmail').mockResolvedValue(null);
    vi.spyOn(userRepository, 'createUser').mockResolvedValue({
      id: 42,
      full_name: 'Aria Kapoor',
      email: 'aria@example.com',
      role: 'customer',
      is_email_verified: 0,
      is_active: 1,
    });
    vi.spyOn(userRepository, 'findLatestOtp').mockResolvedValue(null);
    const otpSpy = vi.spyOn(userRepository, 'createOtpRecord').mockResolvedValue(1);
    const mailSpy = vi.spyOn(emailService, 'sendMail').mockResolvedValue({ messageId: '<msg-1>' });

    const res = await request(app).post('/api/auth/register').send({
      fullName: 'Aria Kapoor',
      email: 'aria@example.com',
      password: 'StrongPassword1',
    });

    expect(res.status).toBe(201);
    expect(res.body.data.requiresVerification).toBe(true);
    expect(otpSpy).toHaveBeenCalledTimes(1);
    expect(otpSpy.mock.calls[0][0].otpHash).toMatch(/^[a-f0-9]{64}$/);
    expect(mailSpy).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(res.body)).not.toMatch(/otp_hash/);
  });

  it('POST /api/auth/verify-otp rejects expired or invalid OTP and increments attempts', async () => {
    vi.spyOn(userRepository, 'findByEmail').mockResolvedValue({
      id: 42,
      full_name: 'Aria Kapoor',
      email: 'aria@example.com',
      role: 'customer',
      is_email_verified: 0,
      is_active: 1,
    });
    vi.spyOn(userRepository, 'findLatestOtp').mockResolvedValue({
      id: 7,
      otp_hash: cryptoUtils.hashOtp('aria@example.com', 'register', '123456'),
      attempts: 1,
      max_attempts: 5,
      expires_at: new Date(Date.now() + 180000),
      consumed_at: null,
    });
    const incSpy = vi.spyOn(userRepository, 'incrementOtpAttempts').mockResolvedValue();

    const res = await request(app).post('/api/auth/verify-otp').send({
      email: 'aria@example.com',
      otp: '999999',
    });

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('OTP_MISMATCH');
    expect(incSpy).toHaveBeenCalledWith(7);
  });

  it('POST /api/auth/verify-otp verifies valid OTP and sets HttpOnly cookie', async () => {
    const validOtp = '654321';
    vi.spyOn(userRepository, 'findByEmail').mockResolvedValue({
      id: 42,
      full_name: 'Aria Kapoor',
      email: 'aria@example.com',
      role: 'customer',
      is_email_verified: 0,
      is_active: 1,
    });
    vi.spyOn(userRepository, 'findLatestOtp').mockResolvedValue({
      id: 7,
      otp_hash: cryptoUtils.hashOtp('aria@example.com', 'register', validOtp),
      attempts: 0,
      max_attempts: 5,
      expires_at: new Date(Date.now() + 180000),
      consumed_at: null,
    });
    vi.spyOn(userRepository, 'consumeOtp').mockResolvedValue();
    vi.spyOn(userRepository, 'markEmailVerified').mockResolvedValue();
    vi.spyOn(userRepository, 'findPublicById').mockResolvedValue({
      id: 42,
      full_name: 'Aria Kapoor',
      email: 'aria@example.com',
      role: 'customer',
      is_email_verified: 1,
      is_active: 1,
    });

    const res = await request(app).post('/api/auth/verify-otp').send({
      email: 'aria@example.com',
      otp: validOtp,
    });

    expect(res.status).toBe(200);
    expect(res.body.data.user.is_email_verified).toBe(1);
    expect(res.headers['set-cookie']?.join(';')).toContain('aurelia_auth_token=');
    expect(res.headers['set-cookie']?.join(';')).toContain('HttpOnly');
  });

  it('POST /api/auth/resend-otp enforces 60-second cooldown', async () => {
    vi.spyOn(userRepository, 'findByEmail').mockResolvedValue({
      id: 42,
      email: 'aria@example.com',
      is_email_verified: 0,
      is_active: 1,
    });
    vi.spyOn(userRepository, 'findLatestOtp').mockResolvedValue({
      id: 7,
      last_sent_at: new Date(Date.now() - 10000),
      consumed_at: null,
    });

    const res = await request(app).post('/api/auth/resend-otp').send({
      email: 'aria@example.com',
      purpose: 'register',
    });

    expect(res.status).toBe(429);
    expect(res.body.code).toBe('OTP_COOLDOWN');
  });

  it('rejects customer access to admin endpoints with 403', async () => {
    const jwt = require('jsonwebtoken');
    const customerToken = jwt.sign({ sub: '42', role: 'customer' }, process.env.JWT_SECRET);
    vi.spyOn(userRepository, 'findPublicById').mockResolvedValue({
      id: 42,
      email: 'aria@example.com',
      role: 'customer',
      is_active: 1,
    });

    const res = await request(app)
      .get('/api/admin/dashboard')
      .set('Authorization', `Bearer ${customerToken}`);

    expect(res.status).toBe(403);
    expect(res.body.code).toBe('FORBIDDEN');
  });

  it('POST /api/auth/register rejects duplicate verified email with 409 and cleans up OTP if Brevo fails', async () => {
    vi.spyOn(userRepository, 'findByEmail').mockResolvedValueOnce({
      id: 1,
      email: 'verified@example.com',
      is_email_verified: 1,
    });
    const dupRes = await request(app).post('/api/auth/register').send({
      fullName: 'Existing User',
      email: 'verified@example.com',
      password: 'StrongPassword1',
    });
    expect(dupRes.status).toBe(409);
    expect(dupRes.body.code).toBe('EMAIL_EXISTS');

    vi.spyOn(userRepository, 'findByEmail').mockResolvedValueOnce(null);
    vi.spyOn(userRepository, 'createUser').mockResolvedValueOnce({
      id: 43,
      full_name: 'Retry User',
      email: 'retry@example.com',
      is_email_verified: 0,
    });
    vi.spyOn(userRepository, 'findLatestOtp').mockResolvedValueOnce(null);
    vi.spyOn(userRepository, 'createOtpRecord').mockResolvedValueOnce(99);
    const consumeSpy = vi.spyOn(userRepository, 'consumeOtp').mockResolvedValueOnce();
    vi.spyOn(emailService, 'sendMail').mockRejectedValueOnce(
      Object.assign(new Error('Brevo API authentication failed'), { statusCode: 503, code: 'BREVO_AUTH_FAILED', isOperational: true })
    );

    const failRes = await request(app).post('/api/auth/register').send({
      fullName: 'Retry User',
      email: 'retry@example.com',
      password: 'StrongPassword1',
    });
    expect(failRes.status).toBe(503);
    expect(failRes.body.code).toBe('BREVO_AUTH_FAILED');
    expect(consumeSpy).toHaveBeenCalledWith(99);
  });

  it('POST /api/auth/verify-otp rejects expired OTP with 400 OTP_EXPIRED and maps DB cert errors to 503', async () => {
    vi.spyOn(userRepository, 'findByEmail').mockResolvedValueOnce({
      id: 42,
      email: 'aria@example.com',
      is_email_verified: 0,
    });
    vi.spyOn(userRepository, 'findLatestOtp').mockResolvedValueOnce({
      id: 8,
      otp_hash: cryptoUtils.hashOtp('aria@example.com', 'register', '123456'),
      attempts: 0,
      max_attempts: 5,
      expires_at: new Date(Date.now() - 60000),
      consumed_at: null,
    });

    const expRes = await request(app).post('/api/auth/verify-otp').send({
      email: 'aria@example.com',
      otp: '123456',
    });
    expect(expRes.status).toBe(400);
    expect(expRes.body.code).toBe('OTP_EXPIRED');

    vi.spyOn(userRepository, 'findByEmail').mockRejectedValueOnce(
      Object.assign(new Error('CA certificate not found'), { code: 'DB_CA_CERT_NOT_FOUND' })
    );
    const dbDownRes = await request(app).post('/api/auth/register').send({
      fullName: 'Aria Kapoor',
      email: 'aria@example.com',
      password: 'StrongPassword1',
    });
    expect(dbDownRes.status).toBe(503);
    expect(dbDownRes.body.code).toBe('DB_CA_CERT_NOT_FOUND');
    expect(dbDownRes.body.message).not.toBe('Internal server error.');
  });
});
