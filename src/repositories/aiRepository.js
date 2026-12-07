const db = require('../config/db');
const productRepository = require('./productRepository');

async function getOrCreateConversation({ userId = null, sessionKey, feature = 'assistant', title = null }) {
  const existing = await db.query(
    'SELECT * FROM ai_conversations WHERE session_key = ? AND feature = ? LIMIT 1',
    [sessionKey, feature]
  );
  if (existing.length) return existing[0];
  const res = await db.query(
    'INSERT INTO ai_conversations (user_id, session_key, feature, title) VALUES (?, ?, ?, ?)',
    [userId, sessionKey, feature, title]
  );
  const rows = await db.query('SELECT * FROM ai_conversations WHERE id = ? LIMIT 1', [res.insertId]);
  return rows[0];
}

async function appendMessage({ conversationId, role, content, recommendedProductIds = null, provider = null, tokenUsage = null }) {
  await db.query(
    `INSERT INTO ai_messages (conversation_id, role, content, recommended_product_ids, provider, token_usage)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [
      conversationId,
      role,
      content,
      recommendedProductIds ? JSON.stringify(recommendedProductIds) : null,
      provider,
      tokenUsage,
    ]
  );
}

async function listConversationMessages(userId, feature = 'assistant', limit = 30) {
  const rows = await db.query(
    `SELECT m.id, m.role, m.content, m.recommended_product_ids, m.provider, m.created_at
     FROM ai_messages m
     JOIN ai_conversations c ON c.id = m.conversation_id
     WHERE c.user_id = ? AND c.feature = ?
     ORDER BY m.id DESC
     LIMIT ${Number(limit)}`,
    [userId, feature]
  );
  return rows.reverse();
}

async function countTodayAiRequests() {
  const rows = await db.query(
    `SELECT COUNT(*) AS count FROM ai_messages
     WHERE role = 'assistant' AND provider != 'none' AND created_at >= CURDATE()`
  );
  return Number(rows[0]?.count || 0);
}

async function fetchCatalogSnapshotForGrounding({ queryText = '', department = null, maxBudget = null, limit = 24 } = {}) {
  const conditions = ['p.is_active = 1'];
  const params = [];
  if (department) {
    conditions.push('c.department = ?');
    params.push(department);
  }
  if (maxBudget !== null && maxBudget !== undefined) {
    conditions.push('COALESCE(p.sale_price, p.price) <= ?');
    params.push(Number(maxBudget));
  }
  if (queryText) {
    const terms = queryText
      .toLowerCase()
      .split(/\s+/)
      .map((t) => t.replace(/[^a-z0-9]/g, ''))
      .filter((t) => t.length >= 3)
      .slice(0, 4);
    if (terms.length) {
      const orClauses = terms
        .map(() => '(p.name LIKE ? OR p.short_description LIKE ? OR p.material LIKE ? OR p.skin_type LIKE ? OR c.name LIKE ?)')
        .join(' OR ');
      conditions.push(`(${orClauses})`);
      terms.forEach((t) => {
        const like = `%${t}%`;
        params.push(like, like, like, like, like);
      });
    }
  }

  const rows = await db.query(
    `SELECT p.id, p.name, p.slug, p.sku, p.short_description, p.price, p.sale_price,
            p.stock_quantity, p.material, p.color, p.skin_type, p.ingredients, p.usage_instructions,
            p.rating_avg, c.name AS category_name, c.slug AS category_slug, c.department
     FROM products p
     JOIN categories c ON c.id = p.category_id
     WHERE ${conditions.join(' AND ')}
     ORDER BY p.is_featured DESC, p.is_best_seller DESC, p.view_count DESC
     LIMIT ${Number(limit)}`,
    params
  );

  if (!rows.length && queryText) {
    // Broad fallback of active items if narrow search returned 0
    const broad = await db.query(
      `SELECT p.id, p.name, p.slug, p.sku, p.short_description, p.price, p.sale_price,
              p.stock_quantity, p.material, p.color, p.skin_type, p.ingredients, p.usage_instructions,
              p.rating_avg, c.name AS category_name, c.slug AS category_slug, c.department
       FROM products p
       JOIN categories c ON c.id = p.category_id
       WHERE p.is_active = 1
       ORDER BY p.is_featured DESC, p.is_best_seller DESC, p.view_count DESC
       LIMIT ${Number(limit)}`
    );
    return productRepository.attachMediaAndVariants(broad);
  }

  return productRepository.attachMediaAndVariants(rows);
}

async function fetchPersonalizedRecommendations({ userId = null, productId = null, recentIds = [], limit = 8 } = {}) {
  const excluded = new Set([productId, ...recentIds].filter(Boolean).map(Number));
  let preferredCategoryIds = [];

  if (userId) {
    const wishCats = await db.query(
      `SELECT DISTINCT p.category_id
       FROM wishlist_items wi
       JOIN wishlists w ON w.id = wi.wishlist_id
       JOIN products p ON p.id = wi.product_id
       WHERE w.user_id = ? LIMIT 5`,
      [userId]
    );
    preferredCategoryIds = wishCats.map((r) => r.category_id);
  }

  if (productId && !preferredCategoryIds.length) {
    const pRows = await db.query('SELECT category_id FROM products WHERE id = ? LIMIT 1', [productId]);
    if (pRows.length) preferredCategoryIds.push(pRows[0].category_id);
  }

  const rows = await db.query(
    `SELECT p.*, c.name AS category_name, c.slug AS category_slug, c.department
     FROM products p
     JOIN categories c ON c.id = p.category_id
     WHERE p.is_active = 1 AND p.stock_quantity > 0
     ORDER BY ${
       preferredCategoryIds.length
         ? `(p.category_id IN (${preferredCategoryIds.map(() => '?').join(',')})) DESC,`
         : ''
     } p.is_best_seller DESC, p.rating_avg DESC, p.view_count DESC
     LIMIT ${Number(limit) + 8}`,
    preferredCategoryIds
  );

  const filtered = rows.filter((r) => !excluded.has(Number(r.id))).slice(0, limit);
  return productRepository.attachMediaAndVariants(filtered);
}

module.exports = {
  getOrCreateConversation,
  appendMessage,
  listConversationMessages,
  countTodayAiRequests,
  fetchCatalogSnapshotForGrounding,
  fetchPersonalizedRecommendations,
};
