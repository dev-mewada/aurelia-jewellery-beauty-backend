const db = require('../config/db');
const productRepository = require('./productRepository');

async function getOrCreateWishlist(userId) {
  const rows = await db.query('SELECT id FROM wishlists WHERE user_id = ? LIMIT 1', [userId]);
  if (rows.length) return rows[0].id;
  const res = await db.query('INSERT INTO wishlists (user_id) VALUES (?)', [userId]);
  return res.insertId;
}

async function listWishlist(userId) {
  const wishlistId = await getOrCreateWishlist(userId);
  const rows = await db.query(
    `SELECT p.*, c.name AS category_name, c.slug AS category_slug, c.department AS department,
            sc.name AS subcategory_name, sc.slug AS subcategory_slug
     FROM wishlist_items wi
     JOIN products p ON p.id = wi.product_id
     JOIN categories c ON c.id = p.category_id
     LEFT JOIN categories sc ON sc.id = p.subcategory_id
     WHERE wi.wishlist_id = ? AND p.is_active = 1
     ORDER BY wi.created_at DESC`,
    [wishlistId]
  );
  return productRepository.attachMediaAndVariants(rows);
}

async function addProduct(userId, productId) {
  const wishlistId = await getOrCreateWishlist(userId);
  await db.query(
    'INSERT IGNORE INTO wishlist_items (wishlist_id, product_id) VALUES (?, ?)',
    [wishlistId, productId]
  );
}

async function removeProduct(userId, productId) {
  const wishlistId = await getOrCreateWishlist(userId);
  await db.query('DELETE FROM wishlist_items WHERE wishlist_id = ? AND product_id = ?', [
    wishlistId,
    productId,
  ]);
}

async function getWishlistCount(userId) {
  const rows = await db.query(
    `SELECT COUNT(*) AS count
     FROM wishlist_items wi
     JOIN wishlists w ON w.id = wi.wishlist_id
     WHERE w.user_id = ?`,
    [userId]
  );
  return Number(rows[0]?.count || 0);
}

module.exports = {
  listWishlist,
  addProduct,
  removeProduct,
  getWishlistCount,
};
