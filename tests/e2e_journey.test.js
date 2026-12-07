import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcrypt';

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'aurelia_test_jwt_secret_key_for_vitest_only_123456';
process.env.OTP_HMAC_SECRET = 'aurelia_test_otp_hmac_secret_for_vitest_only_123456';

const app = require('../src/app');
const userRepository = require('../src/repositories/userRepository');
const categoryRepository = require('../src/repositories/categoryRepository');
const productRepository = require('../src/repositories/productRepository');
const cartRepository = require('../src/repositories/cartRepository');
const wishlistRepository = require('../src/repositories/wishlistRepository');
const orderRepository = require('../src/repositories/orderRepository');
const reviewRepository = require('../src/repositories/reviewRepository');
const adminRepository = require('../src/repositories/adminRepository');
const emailService = require('../src/emails/emailService');
const cryptoUtils = require('../src/utils/cryptoUtils');

describe('Phase 9 — Complete Customer & Admin End-to-End Journey (Mocked DB/Email)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('prevents empty minPrice/maxPrice query params from coercing to 0', async () => {
    const spy = vi.spyOn(productRepository, 'listProducts').mockResolvedValue({
      items: [],
      pagination: { page: 1, limit: 12, total: 0, totalPages: 1 },
    });

    const res = await request(app).get('/api/products?minPrice=&maxPrice=');
    expect(res.status).toBe(200);
    expect(spy.mock.calls[0][0].minPrice).toBeUndefined();
    expect(spy.mock.calls[0][0].maxPrice).toBeUndefined();
  });

  it('completes customer journey: register -> OTP -> login -> browse -> wishlist -> cart -> COD checkout -> My Orders -> logout', async () => {
    const passwordHash = await bcrypt.hash('LuxuryPass1', 4);
    const otpCode = '482910';

    // 1. Register
    vi.spyOn(userRepository, 'findByEmail').mockResolvedValueOnce(null);
    vi.spyOn(userRepository, 'createUser').mockResolvedValue({
      id: 77,
      full_name: 'Diya Sen',
      email: 'diya@example.com',
      role: 'customer',
      is_email_verified: 0,
      is_active: 1,
    });
    vi.spyOn(userRepository, 'findLatestOtp').mockResolvedValueOnce(null);
    vi.spyOn(userRepository, 'createOtpRecord').mockResolvedValue(1);
    vi.spyOn(emailService, 'sendMail').mockResolvedValue({ messageId: '<test-otp>' });

    const reg = await request(app).post('/api/auth/register').send({
      fullName: 'Diya Sen',
      email: 'diya@example.com',
      password: 'LuxuryPass1',
    });
    expect(reg.status).toBe(201);

    // 2. Verify OTP
    vi.spyOn(userRepository, 'findByEmail').mockResolvedValueOnce({
      id: 77,
      full_name: 'Diya Sen',
      email: 'diya@example.com',
      role: 'customer',
      is_email_verified: 0,
      is_active: 1,
    });
    vi.spyOn(userRepository, 'findLatestOtp').mockResolvedValueOnce({
      id: 1,
      otp_hash: cryptoUtils.hashOtp('diya@example.com', 'register', otpCode),
      attempts: 0,
      max_attempts: 5,
      expires_at: new Date(Date.now() + 180000),
      consumed_at: null,
    });
    vi.spyOn(userRepository, 'consumeOtp').mockResolvedValue();
    vi.spyOn(userRepository, 'markEmailVerified').mockResolvedValue();
    vi.spyOn(userRepository, 'findPublicById').mockResolvedValue({
      id: 77,
      full_name: 'Diya Sen',
      email: 'diya@example.com',
      role: 'customer',
      is_email_verified: 1,
      is_active: 1,
    });

    const verify = await request(app)
      .post('/api/auth/verify-otp')
      .send({ email: 'diya@example.com', otp: otpCode });
    expect(verify.status).toBe(200);
    const cookieHeader = verify.headers['set-cookie'][0];
    expect(cookieHeader).toContain('aurelia_auth_token=');

    // 3. Login
    vi.spyOn(userRepository, 'findByEmail').mockResolvedValueOnce({
      id: 77,
      full_name: 'Diya Sen',
      email: 'diya@example.com',
      password_hash: passwordHash,
      role: 'customer',
      is_email_verified: 1,
      is_active: 1,
      failed_login_attempts: 0,
      locked_until: null,
    });
    vi.spyOn(userRepository, 'recordSuccessfulLogin').mockResolvedValue();

    const login = await request(app)
      .post('/api/auth/login')
      .send({ email: 'diya@example.com', password: 'LuxuryPass1' });
    expect(login.status).toBe(200);
    const token = login.body.data.token;

    // 4. Browse categories, suggestions & product detail
    vi.spyOn(categoryRepository, 'listCategories').mockResolvedValue([
      { id: 3, name: 'Women Jewellery', slug: 'women-jewellery', department: 'jewellery' },
    ]);
    vi.spyOn(productRepository, 'searchSuggestions').mockResolvedValue([
      { id: 10, name: 'Solitaire Drops', slug: 'solitaire-drops', price: 3500, sale_price: null },
    ]);
    vi.spyOn(productRepository, 'findBySlug').mockResolvedValue({
      id: 10,
      name: 'Solitaire Drops',
      slug: 'solitaire-drops',
      price: 3500,
      stock_quantity: 5,
      is_active: 1,
      variants: [],
      images: [],
    });
    vi.spyOn(productRepository, 'incrementViewCount').mockResolvedValue();
    vi.spyOn(productRepository, 'listRelatedProducts').mockResolvedValue([]);
    vi.spyOn(reviewRepository, 'listApprovedForProduct').mockResolvedValue([]);

    expect((await request(app).get('/api/categories')).status).toBe(200);
    expect((await request(app).get('/api/products/suggestions?q=Solitaire')).status).toBe(200);
    expect((await request(app).get('/api/products/solitaire-drops')).status).toBe(200);

    // 5. Wishlist add & remove
    vi.spyOn(productRepository, 'findById').mockResolvedValue({
      id: 10,
      name: 'Solitaire Drops',
      stock_quantity: 5,
      is_active: 1,
      variants: [],
    });
    vi.spyOn(wishlistRepository, 'addProduct').mockResolvedValue();
    vi.spyOn(wishlistRepository, 'listWishlist').mockResolvedValue([{ id: 10, name: 'Solitaire Drops' }]);
    const wishAdd = await request(app)
      .post('/api/wishlist/10')
      .set('Authorization', `Bearer ${token}`);
    expect(wishAdd.status).toBe(201);
    expect(wishAdd.body.data.count).toBe(1);

    // 6. Cart add + stock rejection check
    vi.spyOn(cartRepository, 'addItem').mockResolvedValue();
    vi.spyOn(cartRepository, 'getCartDetails').mockResolvedValue({
      items: [{ item_id: 1, product_id: 10, quantity: 1, unit_price: 3500, line_total: 3500 }],
      summary: { itemCount: 1, subtotal: 3500, shippingAmount: 0, taxAmount: 105, estimatedTotal: 3605 },
    });

    const overStock = await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${token}`)
      .send({ productId: 10, quantity: 9 });
    expect(overStock.status).toBe(409);
    expect(overStock.body.code).toBe('OUT_OF_STOCK');

    const cartAdd = await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${token}`)
      .send({ productId: 10, quantity: 1 });
    expect(cartAdd.status).toBe(201);

    // 7. Checkout COD & My Orders
    vi.spyOn(userRepository, 'findAddressById').mockResolvedValue({
      id: 9,
      recipient_name: 'Diya Sen',
      phone: '+919988776655',
      line1: '42 Heritage Blvd',
      city: 'Delhi',
      state: 'DL',
      postal_code: '110001',
      country: 'India',
    });
    vi.spyOn(orderRepository, 'createOrderFromCart').mockResolvedValue({
      id: 205,
      order_number: 'AUR-20261207-E2E001',
      status: 'pending',
      payment_method: 'COD',
      total_amount: 3605,
      items: [{ id: 1, product_name_snapshot: 'Solitaire Drops', quantity: 1, line_total: 3500 }],
    });
    const orderRes = await request(app)
      .post('/api/orders/checkout')
      .set('Authorization', `Bearer ${token}`)
      .send({ addressId: 9, paymentMethod: 'COD' });
    expect(orderRes.status).toBe(201);
    expect(orderRes.body.data.order.order_number).toBe('AUR-20261207-E2E001');

    vi.spyOn(orderRepository, 'listOrdersByUser').mockResolvedValue([
      { id: 205, order_number: 'AUR-20261207-E2E001', status: 'pending', total_amount: 3605, items: [] },
    ]);
    const myOrders = await request(app).get('/api/orders').set('Authorization', `Bearer ${token}`);
    expect(myOrders.status).toBe(200);
    expect(myOrders.body.data.orders[0].order_number).toBe('AUR-20261207-E2E001');

    // 8. Logout
    const logout = await request(app).post('/api/auth/logout');
    expect(logout.status).toBe(200);
    expect(logout.headers['set-cookie']?.join(';')).toContain('aurelia_auth_token=;');
  });

  it('completes admin flow: product creation (blank optional fields), inventory adjust, and order status update', async () => {
    const adminHash = await bcrypt.hash('AdminPass123', 4);
    vi.spyOn(userRepository, 'findByEmail').mockResolvedValue({
      id: 1,
      full_name: 'Atelier Admin',
      email: 'admin@example.com',
      password_hash: adminHash,
      role: 'admin',
      is_email_verified: 1,
      is_active: 1,
      failed_login_attempts: 0,
      locked_until: null,
    });
    vi.spyOn(userRepository, 'recordSuccessfulLogin').mockResolvedValue();
    vi.spyOn(userRepository, 'findPublicById').mockResolvedValue({
      id: 1,
      full_name: 'Atelier Admin',
      email: 'admin@example.com',
      role: 'admin',
      is_active: 1,
    });

    const login = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@example.com', password: 'AdminPass123' });
    expect(login.status).toBe(200);
    const adminToken = login.body.data.token;

    vi.spyOn(categoryRepository, 'findById').mockResolvedValue({ id: 3, name: 'Women Jewellery' });
    vi.spyOn(productRepository, 'findBySlug').mockResolvedValue(null);
    vi.spyOn(productRepository, 'createProduct').mockResolvedValue(501);
    vi.spyOn(productRepository, 'findById').mockResolvedValue({
      id: 501,
      name: 'Velvet Gold Cuff',
      slug: 'velvet-gold-cuff',
      sku: 'AUR-CUFF-501',
      price: 6800,
      stock_quantity: 10,
    });
    vi.spyOn(adminRepository, 'logAdminActivity').mockResolvedValue();

    const created = await request(app)
      .post('/api/admin/products')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Velvet Gold Cuff',
        sku: 'AUR-CUFF-501',
        description: 'Sculpted 18k gold-vermeil cuff handcrafted in our studio.',
        categoryId: 3,
        subcategoryId: '',
        price: 6800,
        salePrice: '',
        stockQuantity: 10,
      });
    expect(created.status).toBe(201);
    expect(created.body.data.product.id).toBe(501);

    vi.spyOn(adminRepository, 'adjustInventory').mockResolvedValue();
    const inv = await request(app)
      .post('/api/admin/inventory/adjust')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ productId: 501, quantityDelta: 5, note: 'Restock batch' });
    expect(inv.status).toBe(200);

    vi.spyOn(orderRepository, 'findOrderById').mockResolvedValue({
      id: 205,
      order_number: 'AUR-20261207-E2E001',
      customer_name: 'Diya Sen',
      customer_email: 'diya@example.com',
    });
    vi.spyOn(orderRepository, 'updateOrderStatus').mockResolvedValue({
      id: 205,
      order_number: 'AUR-20261207-E2E001',
      status: 'confirmed',
    });

    const statusUpdate = await request(app)
      .patch('/api/admin/orders/205/status')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'confirmed' });
    expect(statusUpdate.status).toBe(200);
    expect(statusUpdate.body.data.order.status).toBe('confirmed');
  });
});
