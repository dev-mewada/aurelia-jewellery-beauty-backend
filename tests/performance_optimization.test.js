import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'aurelia_test_jwt_secret_key_for_vitest_only_123456';

const app = require('../src/app');
const db = require('../src/config/db');
const memoryCache = require('../src/utils/memoryCache');
const catalogService = require('../src/services/catalogService');
const categoryRepository = require('../src/repositories/categoryRepository');
const productRepository = require('../src/repositories/productRepository');
const reviewRepository = require('../src/repositories/reviewRepository');
const adminRepository = require('../src/repositories/adminRepository');
const aiRepository = require('../src/repositories/aiRepository');
const userRepository = require('../src/repositories/userRepository');
const cartRepository = require('../src/repositories/cartRepository');

describe('Backend Performance, Caching & Query Optimization Tests', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    memoryCache.setEnabledInTest(false);
    memoryCache.clear();
  });

  afterEach(() => {
    memoryCache.setEnabledInTest(false);
    memoryCache.clear();
  });

  it('coalesces concurrent cache-misses and invalidates catalog entries cleanly', async () => {
    memoryCache.setEnabledInTest(true);
    let calls = 0;
    const loader = vi.fn(async () => {
      calls += 1;
      await new Promise((r) => setTimeout(r, 15));
      return [{ id: 1, name: 'Rings' }];
    });

    const key = memoryCache.buildKey('categories', { department: 'all' });
    const [r1, r2, r3] = await Promise.all([
      memoryCache.getOrSet(key, 60_000, loader),
      memoryCache.getOrSet(key, 60_000, loader),
      memoryCache.getOrSet(key, 60_000, loader),
    ]);

    expect(calls).toBe(1);
    expect(r1).toEqual(r2);
    expect(r2).toEqual(r3);

    const hit = await memoryCache.getOrSet(key, 60_000, loader);
    expect(calls).toBe(1);
    expect(hit).toEqual([{ id: 1, name: 'Rings' }]);

    memoryCache.invalidateCatalog();
    await memoryCache.getOrSet(key, 60_000, loader);
    expect(calls).toBe(2);
  });

  it('sets public Cache-Control headers on GET /api/home, /categories, /products, /banners, and /products/:slug', async () => {
    vi.spyOn(categoryRepository, 'listCategories').mockResolvedValue([
      { id: 1, name: 'Rings', slug: 'rings', department: 'jewellery' },
    ]);
    vi.spyOn(productRepository, 'listProducts').mockResolvedValue({
      items: [{ id: 10, name: 'Dome Ring', slug: 'dome-ring', price: 4500 }],
      pagination: { page: 1, limit: 12, total: 1, totalPages: 1 },
    });
    vi.spyOn(adminRepository, 'listBanners').mockResolvedValue([]);
    vi.spyOn(productRepository, 'findBySlug').mockResolvedValue({
      id: 10,
      name: 'Dome Ring',
      slug: 'dome-ring',
      category_id: 1,
      department: 'jewellery',
      price: 4500,
    });
    vi.spyOn(productRepository, 'incrementViewCount').mockResolvedValue();
    vi.spyOn(productRepository, 'listRelatedProducts').mockResolvedValue([]);
    vi.spyOn(reviewRepository, 'listApprovedForProduct').mockResolvedValue([]);

    const [homeRes, catRes, prodRes, bannerRes, detailRes] = await Promise.all([
      request(app).get('/api/home'),
      request(app).get('/api/categories'),
      request(app).get('/api/products?prioritizeDepartment=true&limit=12'),
      request(app).get('/api/banners?placement=hero'),
      request(app).get('/api/products/dome-ring'),
    ]);

    expect(homeRes.status).toBe(200);
    expect(homeRes.headers['cache-control']).toContain('public');
    expect(homeRes.body.data.categories).toHaveLength(1);
    expect(homeRes.body.data.jewellery).toHaveLength(1);

    expect(catRes.headers['cache-control']).toContain('public');
    expect(prodRes.headers['cache-control']).toContain('public');
    expect(bannerRes.headers['cache-control']).toContain('public');
    expect(detailRes.headers['cache-control']).toContain('public');
  });

  it('keeps personalized cart and authenticated AI recommendations strictly non-publicly cacheable', async () => {
    const token = jwt.sign({ sub: '22', role: 'customer' }, process.env.JWT_SECRET);
    vi.spyOn(userRepository, 'findPublicById').mockResolvedValue({
      id: 22,
      email: 'client@example.com',
      role: 'customer',
      is_active: 1,
    });
    vi.spyOn(cartRepository, 'getCartDetails').mockResolvedValue({
      cartId: 1,
      items: [],
      summary: { itemCount: 0, subtotal: 0, shippingAmount: 0, taxAmount: 0, estimatedTotal: 0 },
    });
    vi.spyOn(aiRepository, 'fetchPersonalizedRecommendations').mockResolvedValue([]);

    const [cartRes, authRecRes, anonRecRes] = await Promise.all([
      request(app).get('/api/cart').set('Authorization', `Bearer ${token}`),
      request(app).get('/api/ai/recommendations').set('Authorization', `Bearer ${token}`),
      request(app).get('/api/ai/recommendations'),
    ]);

    expect(cartRes.status).toBe(200);
    expect(cartRes.headers['cache-control']).toContain('no-store');
    expect(cartRes.headers['cache-control']).toContain('private');

    expect(authRecRes.status).toBe(200);
    expect(authRecRes.headers['cache-control']).toContain('no-store');
    expect(authRecRes.headers['cache-control']).toContain('private');

    expect(anonRecRes.status).toBe(200);
    expect(anonRecRes.headers['cache-control']).toContain('public');
    expect(anonRecRes.headers.vary).toMatch(/Authorization/i);
  });

  it('does not block getProductDetail response on incrementViewCount latency', async () => {
    vi.spyOn(productRepository, 'findBySlug').mockResolvedValue({
      id: 55,
      name: 'Pearlescent Studs',
      slug: 'pearlescent-studs',
      category_id: 2,
      department: 'jewellery',
      price: 3900,
    });
    vi.spyOn(productRepository, 'listRelatedProducts').mockResolvedValue([]);
    vi.spyOn(reviewRepository, 'listApprovedForProduct').mockResolvedValue([]);
    vi.spyOn(productRepository, 'incrementViewCount').mockImplementation(
      () => new Promise((resolve) => setTimeout(resolve, 250))
    );

    const start = performance.now();
    const detail = await catalogService.getProductDetail('pearlescent-studs');
    const elapsedMs = performance.now() - start;

    expect(detail.product.id).toBe(55);
    expect(elapsedMs).toBeLessThan(150);
  });

  it('executes product listing COUNT and SELECT queries in parallel using compact projections', async () => {
    const querySpy = vi.spyOn(db, 'query').mockImplementation(async (sql) => {
      if (String(sql).includes('COUNT(*) AS total')) {
        return [{ total: 1 }];
      }
      if (String(sql).includes('FROM products p')) {
        return [
          {
            id: 1,
            name: 'Vermeil Chain',
            slug: 'vermeil-chain',
            sku: 'AUR-1',
            category_id: 1,
            price: '4200.00',
            sale_price: null,
            rating_avg: '4.9',
            is_featured: 1,
            is_best_seller: 1,
            is_new_arrival: 0,
            is_active: 1,
          },
        ];
      }
      return [];
    });

    const result = await productRepository.listProducts(
      { page: 1, limit: 12 },
      { compact: true, prioritizeDepartment: true }
    );

    expect(result.items).toHaveLength(1);
    expect(result.pagination.total).toBe(1);
    const selectCall = querySpy.mock.calls.find(([sql]) => String(sql).includes('ORDER BY'));
    expect(selectCall[0]).toContain("CASE c.department WHEN 'jewellery' THEN 0");
    expect(selectCall[0]).not.toContain('p.description');
  });
});
