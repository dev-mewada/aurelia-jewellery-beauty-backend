const db = require('../config/db');

async function listApprovedForProduct(productId) {
  return db.query(
    `SELECT r.id, r.rating, r.title, r.comment, r.is_verified_purchase, r.created_at,
            u.full_name AS author_name
     FROM reviews r
     JOIN users u ON u.id = r.user_id
     WHERE r.product_id = ? AND r.status = 'approved'
     ORDER BY r.created_at DESC`,
    [productId]
  );
}

async function upsertReview({ productId, userId, rating, title, comment, isVerifiedPurchase }) {
  return db.withTransaction(async (conn) => {
    await conn.execute(
      `INSERT INTO reviews (product_id, user_id, rating, title, comment, status, is_verified_purchase)
       VALUES (?, ?, ?, ?, ?, 'approved', ?)
       ON DUPLICATE KEY UPDATE
         rating = VALUES(rating),
         title = VALUES(title),
         comment = VALUES(comment),
         status = 'approved',
         is_verified_purchase = GREATEST(is_verified_purchase, VALUES(is_verified_purchase))`,
      [productId, userId, rating, title || null, comment, isVerifiedPurchase ? 1 : 0]
    );

    await conn.execute(
      `UPDATE products p
       SET rating_avg = COALESCE((SELECT ROUND(AVG(r.rating), 2) FROM reviews r WHERE r.product_id = p.id AND r.status = 'approved'), 0.00),
           review_count = (SELECT COUNT(*) FROM reviews r WHERE r.product_id = p.id AND r.status = 'approved')
       WHERE p.id = ?`,
      [productId]
    );
  });
}

async function hasPurchasedProduct(userId, productId) {
  const rows = await db.query(
    `SELECT oi.id FROM order_items oi
     JOIN orders o ON o.id = oi.order_id
     WHERE o.user_id = ? AND oi.product_id = ? AND o.status != 'cancelled'
     LIMIT 1`,
    [userId, productId]
  );
  return rows.length > 0;
}

module.exports = {
  listApprovedForProduct,
  upsertReview,
  hasPurchasedProduct,
};
