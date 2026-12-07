import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'aurelia_test_jwt_secret_key_for_vitest_only_123456';

const app = require('../src/app');
const userRepository = require('../src/repositories/userRepository');
const productRepository = require('../src/repositories/productRepository');
const categoryRepository = require('../src/repositories/categoryRepository');
const orderRepository = require('../src/repositories/orderRepository');
const { detectImageSignature } = require('../src/middleware/uploadMiddleware');

describe('Catalog, Shopping, Admin & AI API Tests', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('GET /api/categories returns category list', async () => {
    vi.spyOn(categoryRepository, 'listCategories').mockResolvedValue([
      { id: 1, name: 'Men Jewellery', slug: 'men-jewellery', department: 'jewellery' },
    ]);
    const res = await request(app).get('/api/categories');
    expect(res.status).toBe(200);
    expect(res.body.data.categories).toHaveLength(1);
  });

  it('GET /api/products validates query params and returns pagination', async () => {
    vi.spyOn(productRepository, 'listProducts').mockResolvedValue({
      items: [{ id: 10, name: 'Vermeil Signet Ring', slug: 'vermeil-signet-ring', price: 4200 }],
      pagination: { page: 1, limit: 12, total: 1, totalPages: 1 },
    });

    const res = await request(app).get('/api/products?department=jewellery&sort=price_asc');
    expect(res.status).toBe(200);
    expect(res.body.data.products[0].slug).toBe('vermeil-signet-ring');
    expect(res.body.meta.pagination.total).toBe(1);
  });

  it('POST /api/orders/checkout rejects unauthenticated requests', async () => {
    const res = await request(app).post('/api/orders/checkout').send({ paymentMethod: 'COD' });
    expect(res.status).toBe(401);
  });

  it('POST /api/orders/checkout creates COD order for authenticated user', async () => {
    const token = jwt.sign({ sub: '11', role: 'customer' }, process.env.JWT_SECRET);
    vi.spyOn(userRepository, 'findPublicById').mockResolvedValue({
      id: 11,
      full_name: 'Meera Dev',
      email: 'meera@example.com',
      role: 'customer',
      is_active: 1,
    });
    vi.spyOn(userRepository, 'findAddressById').mockResolvedValue({
      id: 5,
      recipient_name: 'Meera Dev',
      phone: '+919876543210',
      line1: '12 Atelier Lane',
      city: 'Mumbai',
      state: 'MH',
      postal_code: '400001',
      country: 'India',
    });
    vi.spyOn(orderRepository, 'createOrderFromCart').mockResolvedValue({
      id: 101,
      order_number: 'AUR-20261207-ABC123',
      status: 'pending',
      payment_method: 'COD',
      total_amount: 4326,
      items: [],
    });

    const res = await request(app)
      .post('/api/orders/checkout')
      .set('Authorization', `Bearer ${token}`)
      .send({ addressId: 5, paymentMethod: 'COD' });

    expect(res.status).toBe(201);
    expect(res.body.data.order.order_number).toBe('AUR-20261207-ABC123');
    expect(res.body.data.order.payment_method).toBe('COD');
  });

  it('POST /api/ai/assistant/chat degrades gracefully when AI provider is unconfigured', async () => {
    const res = await request(app).post('/api/ai/assistant/chat').send({
      message: 'Recommend gold earrings under 5000',
    });
    expect(res.status).toBe(200);
    expect(res.body.data.configured).toBe(false);
    expect(res.body.data.recommendedProducts).toEqual([]);
  });

  it('rejects non-numeric route id parameters cleanly with 400 INVALID_ID', async () => {
    const token = jwt.sign({ sub: '11', role: 'admin' }, process.env.JWT_SECRET);
    vi.spyOn(userRepository, 'findPublicById').mockResolvedValue({
      id: 11,
      email: 'admin@example.com',
      role: 'admin',
      is_active: 1,
    });
    const res = await request(app)
      .get('/api/admin/products/not-a-number')
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('INVALID_ID');
  });

  it('detectImageSignature accepts PNG/JPEG/WebP and rejects spoofed buffers', () => {
    const pngHeader = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0, 0, 0, 0, 0]);
    const spoofed = Buffer.from('<?php echo "bad"; ?>');
    expect(detectImageSignature(pngHeader)).toBe('image/png');
    expect(detectImageSignature(spoofed)).toBeNull();
  });
});
