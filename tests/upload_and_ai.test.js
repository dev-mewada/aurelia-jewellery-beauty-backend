import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'aurelia_test_jwt_secret_key_for_vitest_only_123456';

const app = require('../src/app');
const userRepository = require('../src/repositories/userRepository');
const productRepository = require('../src/repositories/productRepository');

const VALID_JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(32)]);
const VALID_PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32)]);
const VALID_WEBP = Buffer.concat([
  Buffer.from('RIFF', 'ascii'),
  Buffer.from([0x24, 0x00, 0x00, 0x00]),
  Buffer.from('WEBP', 'ascii'),
  Buffer.alloc(32),
]);

describe('Multer 2.x Upload Validation & Pagination Integration Tests', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('accepts valid JPEG, PNG, and WebP visual search uploads and handles unconfigured AI gracefully', async () => {
    for (const [filename, buf, mime] of [
      ['ring.jpg', VALID_JPEG, 'image/jpeg'],
      ['serum.png', VALID_PNG, 'image/png'],
      ['bracelet.webp', VALID_WEBP, 'image/webp'],
    ]) {
      const res = await request(app)
        .post('/api/ai/visual-search')
        .attach('image', buf, { filename, contentType: mime });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.configured).toBe(false);
    }
  });

  it('rejects missing file on visual search with 400 IMAGE_REQUIRED', async () => {
    const res = await request(app).post('/api/ai/visual-search');
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('IMAGE_REQUIRED');
  });

  it('rejects unsupported MIME types with 400 INVALID_IMAGE_TYPE', async () => {
    const res = await request(app)
      .post('/api/ai/visual-search')
      .attach('image', Buffer.from('%PDF-1.4'), { filename: 'doc.pdf', contentType: 'application/pdf' });

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('INVALID_IMAGE_TYPE');
  });

  it('rejects spoofed image MIME with invalid magic bytes (400 INVALID_IMAGE_SIGNATURE)', async () => {
    const res = await request(app)
      .post('/api/ai/visual-search')
      .attach('image', Buffer.from('not-actually-a-png-payload'), {
        filename: 'evil.png',
        contentType: 'image/png',
      });

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('INVALID_IMAGE_SIGNATURE');
  });

  it('rejects oversized uploads (>4MB) via Multer 2.x limit with 400 UPLOAD_ERROR', async () => {
    const oversized = Buffer.concat([VALID_PNG, Buffer.alloc(4 * 1024 * 1024 + 512)]);
    const res = await request(app)
      .post('/api/ai/visual-search')
      .attach('image', oversized, { filename: 'huge.png', contentType: 'image/png' });

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('UPLOAD_ERROR');
  });

  it('supports paginated admin inventory queries across >60 products', async () => {
    const adminToken = jwt.sign({ sub: '1', role: 'admin' }, process.env.JWT_SECRET);
    vi.spyOn(userRepository, 'findPublicById').mockResolvedValue({
      id: 1,
      email: 'admin@example.com',
      role: 'admin',
      is_active: 1,
    });
    const listSpy = vi.spyOn(productRepository, 'listProducts').mockResolvedValue({
      items: Array.from({ length: 20 }, (_, i) => ({
        id: 21 + i,
        name: `Product ${21 + i}`,
        sku: `SKU-${21 + i}`,
        stock_quantity: 12,
      })),
      pagination: { page: 2, limit: 20, total: 65, totalPages: 4 },
    });

    const res = await request(app)
      .get('/api/admin/products?page=2&limit=20')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.data.products).toHaveLength(20);
    expect(res.body.meta.pagination).toEqual({
      page: 2,
      limit: 20,
      total: 65,
      totalPages: 4,
    });
    expect(listSpy).toHaveBeenCalledWith(
      expect.objectContaining({ page: 2, limit: 20 }),
      { includeInactive: true }
    );
  });
});
