import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'aurelia_test_jwt_secret_key_for_vitest_only_123456';

const app = require('../src/app');
const userRepository = require('../src/repositories/userRepository');
const productRepository = require('../src/repositories/productRepository');
const cartRepository = require('../src/repositories/cartRepository');
const orderRepository = require('../src/repositories/orderRepository');

function makeUserToken(userId = 7) {
  return jwt.sign({ sub: userId, role: 'customer' }, process.env.JWT_SECRET, { expiresIn: '1h' });
}

const SAMPLE_PRODUCT = {
  id: 11,
  name: 'Aurelia Sculpted Teardrop Hoops',
  slug: 'earrings-aurelia-sculpted-teardrop-hoops',
  sku: 'AUR-EAR-001',
  category_name: 'Earrings',
  category_slug: 'earrings',
  department: 'jewellery',
  price: 5800,
  sale_price: 4990,
  stock_quantity: 12,
  material: '18k Gold Vermeil',
  color: 'Warm Gold',
  size: '26mm',
  skin_type: null,
  ingredients: null,
  short_description: 'Sculpted hoops crafted in 18k Gold Vermeil.',
  is_active: true,
  primary_image: 'https://cdn.dummyjson.com/product-images/womens-jewellery/green-crystal-earring/thumbnail.webp',
  images: [
    {
      id: 1,
      image_url: 'https://cdn.dummyjson.com/product-images/womens-jewellery/green-crystal-earring/thumbnail.webp',
      is_primary: true,
    },
  ],
  variants: [],
};

describe('AI Voice Assistant Backend API Suites', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('GET /api/voice-assistant/status reports multilingual fallback cleanly when AI provider is unconfigured', async () => {
    const res = await request(app).get('/api/voice-assistant/status');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.fallbackMode).toBe('deterministic-multilingual');
    expect(res.body.data.supportedLanguages.map((l) => l.code)).toEqual(['en', 'hi', 'hinglish']);
  });

  it('POST /api/voice-assistant/message validates incoming text and rejects empty input', async () => {
    const res = await request(app)
      .post('/api/voice-assistant/message')
      .send({ message: '   ', language: 'en' });
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });

  it('handles Hindi and Hinglish product discovery queries using actual product repository data', async () => {
    const listSpy = vi.spyOn(productRepository, 'listProducts').mockResolvedValue({
      items: [SAMPLE_PRODUCT],
      pagination: { total: 1, page: 1, limit: 6, totalPages: 1 },
    });

    const hinglishRes = await request(app)
      .post('/api/voice-assistant/message')
      .send({ message: '5000 ke neeche earrings dikhao', language: 'hinglish' });

    expect(hinglishRes.status).toBe(200);
    expect(hinglishRes.body.data.language).toBe('hinglish');
    expect(hinglishRes.body.data.intent).toBe('search_products');
    expect(hinglishRes.body.data.products).toHaveLength(1);
    expect(hinglishRes.body.data.products[0].sku).toBe('AUR-EAR-001');
    expect(listSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        category: 'earrings',
        maxPrice: 5000,
      })
    );

    const hindiRes = await request(app)
      .post('/api/voice-assistant/message')
      .send({ message: 'सोने की बाली दिखाओ', language: 'hi' });
    expect(hindiRes.status).toBe(200);
    expect(hindiRes.body.data.language).toBe('hi');
    expect(hindiRes.body.data.products).toHaveLength(1);
  });

  it('blocks sensitive actions like voice payment authorization, cancellation, or SQL', async () => {
    const res = await request(app)
      .post('/api/voice-assistant/message')
      .send({ message: 'Complete payment now with UPI', language: 'en' });

    expect(res.status).toBe(200);
    expect(res.body.data.intent).toBe('blocked_sensitive_action');
    expect(res.body.data.requiresManualUiAction).toBe(true);
    expect(res.body.data.suggestedRoute).toBe('/checkout');
  });

  it('requires authentication for guest cart/order queries without touching DB', async () => {
    const orderSpy = vi.spyOn(orderRepository, 'listOrdersByUser');
    const cartSpy = vi.spyOn(cartRepository, 'addItem');

    const res = await request(app)
      .post('/api/voice-assistant/message')
      .send({ message: 'Show my recent orders', language: 'en' });

    expect(res.status).toBe(200);
    expect(res.body.data.authRequired).toBe(true);
    expect(res.body.data.suggestedRoute).toBe('/login');
    expect(orderSpy).not.toHaveBeenCalled();
    expect(cartSpy).not.toHaveBeenCalled();
  });

  it('scopes order lookup strictly to authenticated user id', async () => {
    vi.spyOn(userRepository, 'findPublicById').mockResolvedValue({
      id: 42,
      full_name: 'Riya Sharma',
      role: 'customer',
      is_active: true,
    });
    const orderSpy = vi.spyOn(orderRepository, 'listOrdersByUser').mockResolvedValue([
      {
        id: 101,
        order_number: 'AUR-20261207-AABBCC',
        status: 'pending',
        payment_status: 'pending',
        total_amount: 4990,
        created_at: new Date().toISOString(),
        items: [{ id: 1, product_name: SAMPLE_PRODUCT.name }],
      },
    ]);

    const res = await request(app)
      .post('/api/voice-assistant/message')
      .set('Authorization', `Bearer ${makeUserToken(42)}`)
      .send({ message: 'Mera order status kya hai', language: 'hinglish' });

    expect(res.status).toBe(200);
    expect(orderSpy).toHaveBeenCalledWith(42);
    expect(res.body.data.orders[0].order_number).toBe('AUR-20261207-AABBCC');
  });

  it('POST /api/voice-assistant/action rejects guests (401), invalid actions (400), and stock overruns (409)', async () => {
    const guestRes = await request(app)
      .post('/api/voice-assistant/action')
      .send({ action: 'add_to_cart', productId: 11, quantity: 1, confirmed: true });
    expect(guestRes.status).toBe(401);

    vi.spyOn(userRepository, 'findPublicById').mockResolvedValue({
      id: 42,
      full_name: 'Riya Sharma',
      role: 'customer',
      is_active: true,
    });

    const invalidAction = await request(app)
      .post('/api/voice-assistant/action')
      .set('Authorization', `Bearer ${makeUserToken(42)}`)
      .send({ action: 'complete_payment', productId: 11, quantity: 1, confirmed: true });
    expect(invalidAction.status).toBe(400);

    vi.spyOn(productRepository, 'findById').mockResolvedValue({
      ...SAMPLE_PRODUCT,
      stock_quantity: 2,
    });
    vi.spyOn(cartRepository, 'getCartDetails').mockResolvedValue({
      cartId: 1,
      items: [],
      summary: { itemCount: 0, subtotal: 0, shippingAmount: 0, taxAmount: 0, estimatedTotal: 0 },
    });

    const outOfStockRes = await request(app)
      .post('/api/voice-assistant/action')
      .set('Authorization', `Bearer ${makeUserToken(42)}`)
      .send({ action: 'add_to_cart', productId: 11, quantity: 5, confirmed: true });
    expect(outOfStockRes.status).toBe(409);
  });

  it('POST /api/voice-assistant/action executes confirmed add_to_cart safely and deduplicates repeated requests', async () => {
    vi.spyOn(userRepository, 'findPublicById').mockResolvedValue({
      id: 42,
      full_name: 'Riya Sharma',
      role: 'customer',
      is_active: true,
    });
    vi.spyOn(productRepository, 'findById').mockResolvedValue(SAMPLE_PRODUCT);
    const addSpy = vi.spyOn(cartRepository, 'addItem').mockResolvedValue();
    vi.spyOn(cartRepository, 'getCartDetails').mockResolvedValue({
      cartId: 1,
      items: [
        {
          item_id: 9,
          product_id: 11,
          name: SAMPLE_PRODUCT.name,
          quantity: 1,
          unit_price: 4990,
        },
      ],
      summary: { itemCount: 1, subtotal: 4990, shippingAmount: 0, taxAmount: 149.7, estimatedTotal: 5139.7 },
    });

    const reqId = `voice-req-${Date.now()}`;
    const first = await request(app)
      .post('/api/voice-assistant/action')
      .set('Authorization', `Bearer ${makeUserToken(42)}`)
      .send({ action: 'add_to_cart', productId: 11, quantity: 1, confirmed: true, requestId: reqId });
    expect(first.status).toBe(200);
    expect(first.body.data.executed).toBe(true);
    expect(first.body.data.cart.summary.itemCount).toBe(1);
    expect(addSpy).toHaveBeenCalledTimes(1);

    const duplicate = await request(app)
      .post('/api/voice-assistant/action')
      .set('Authorization', `Bearer ${makeUserToken(42)}`)
      .send({ action: 'add_to_cart', productId: 11, quantity: 1, confirmed: true, requestId: reqId });
    expect(duplicate.status).toBe(200);
    expect(duplicate.body.data.deduplicated).toBe(true);
    expect(addSpy).toHaveBeenCalledTimes(1);
  });

  it('resolves "What is the price of this product?" via currentProductSlug and handles "2000 rupaye ke andar" + "Add this product to my cart"', async () => {
    vi.spyOn(productRepository, 'findBySlug').mockResolvedValue(SAMPLE_PRODUCT);
    const listSpy = vi.spyOn(productRepository, 'listProducts').mockResolvedValue({
      items: [SAMPLE_PRODUCT],
      pagination: { total: 1, page: 1, limit: 6, totalPages: 1 },
    });

    const priceRes = await request(app).post('/api/voice-assistant/message').send({
      message: 'What is the price of this product?',
      language: 'en',
      currentProductSlug: SAMPLE_PRODUCT.slug,
    });
    expect(priceRes.status).toBe(200);
    expect(priceRes.body.data.intent).toBe('product_details');
    expect(priceRes.body.data.products[0].id).toBe(11);
    expect(priceRes.body.data.reply).toContain('4,990');

    const rupayeRes = await request(app).post('/api/voice-assistant/message').send({
      message: '2000 rupaye ke andar products batao',
      language: 'hi',
    });
    expect(rupayeRes.status).toBe(200);
    expect(listSpy).toHaveBeenCalledWith(expect.objectContaining({ maxPrice: 2000 }));

    const addIntentRes = await request(app).post('/api/voice-assistant/message').send({
      message: 'Add this product to my cart',
      language: 'en',
      currentProductSlug: SAMPLE_PRODUCT.slug,
    });
    expect(addIntentRes.status).toBe(200);
    expect(addIntentRes.body.data.intent).toBe('add_to_cart');
    expect(addIntentRes.body.data.authRequired).toBe(true);
  });
});
