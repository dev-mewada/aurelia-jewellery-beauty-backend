const db = require('../config/db');

async function getDashboardStats({ startDate = null, endDate = null } = {}) {
  const dateFilter = startDate && endDate ? 'AND o.created_at BETWEEN ? AND ?' : '';
  const dateParams = startDate && endDate ? [startDate, endDate] : [];

  const [kpiRows, lowStockRows, recentOrders, salesSeries, categorySales] = await Promise.all([
    db.query(
      `SELECT
        (SELECT COUNT(*) FROM orders o WHERE 1=1 ${dateFilter}) AS total_orders,
        (SELECT COALESCE(SUM(total_amount), 0) FROM orders o WHERE o.status != 'cancelled' ${dateFilter}) AS total_revenue,
        (SELECT COUNT(*) FROM users WHERE role = 'customer') AS total_customers,
        (SELECT COUNT(*) FROM products WHERE is_active = 1) AS total_products,
        (SELECT COUNT(*) FROM orders WHERE status = 'pending') AS pending_orders,
        (SELECT COUNT(*) FROM products WHERE is_active = 1 AND stock_quantity <= 5) AS low_stock_count`,
      [...dateParams, ...dateParams]
    ),
    db.query(
      `SELECT p.id, p.name, p.sku, p.slug, p.stock_quantity, c.name AS category_name
       FROM products p
       JOIN categories c ON c.id = p.category_id
       WHERE p.is_active = 1 AND p.stock_quantity <= 5
       ORDER BY p.stock_quantity ASC, p.id DESC
       LIMIT 12`
    ),
    db.query(
      `SELECT o.id, o.order_number, o.status, o.payment_method, o.payment_status, o.total_amount, o.created_at,
              u.full_name AS customer_name, u.email AS customer_email
       FROM orders o
       JOIN users u ON u.id = o.user_id
       ORDER BY o.created_at DESC
       LIMIT 10`
    ),
    db.query(
      `SELECT DATE_FORMAT(created_at, '%Y-%m-%d') AS day,
              COUNT(*) AS order_count,
              COALESCE(SUM(CASE WHEN status != 'cancelled' THEN total_amount ELSE 0 END), 0) AS revenue
       FROM orders
       WHERE created_at >= DATE_SUB(NOW(), INTERVAL 30 DAY)
       GROUP BY DATE_FORMAT(created_at, '%Y-%m-%d')
       ORDER BY day ASC`
    ),
    db.query(
      `SELECT c.department, c.name AS category_name,
              COALESCE(SUM(CASE WHEN o.id IS NOT NULL THEN oi.line_total ELSE 0 END), 0) AS revenue,
              COALESCE(SUM(CASE WHEN o.id IS NOT NULL THEN oi.quantity ELSE 0 END), 0) AS units_sold
       FROM categories c
       LEFT JOIN products p ON p.category_id = c.id
       LEFT JOIN order_items oi ON oi.product_id = p.id
       LEFT JOIN orders o ON o.id = oi.order_id AND o.status != 'cancelled'
       GROUP BY c.id
       HAVING units_sold > 0
       ORDER BY revenue DESC
       LIMIT 10`
    ),
  ]);

  return {
    kpis: kpiRows[0],
    lowStockProducts: lowStockRows,
    recentOrders,
    salesSeries,
    categorySales,
  };
}

async function listAllOrders({ page = 1, limit = 20, status = null, q = null } = {}) {
  const conditions = [];
  const params = [];
  if (status) {
    conditions.push('o.status = ?');
    params.push(status);
  }
  if (q) {
    conditions.push('(o.order_number LIKE ? OR u.email LIKE ? OR u.full_name LIKE ? OR o.shipping_phone LIKE ?)');
    const like = `%${q}%`;
    params.push(like, like, like, like);
  }
  const whereSql = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const offset = (Number(page) - 1) * Number(limit);

  const countRows = await db.query(
    `SELECT COUNT(*) AS total FROM orders o JOIN users u ON u.id = o.user_id ${whereSql}`,
    params
  );
  const rows = await db.query(
    `SELECT o.*, u.full_name AS customer_name, u.email AS customer_email
     FROM orders o
     JOIN users u ON u.id = o.user_id
     ${whereSql}
     ORDER BY o.created_at DESC
     LIMIT ${Number(limit)} OFFSET ${Number(offset)}`,
    params
  );
  return {
    items: rows,
    pagination: {
      page: Number(page),
      limit: Number(limit),
      total: Number(countRows[0]?.total || 0),
      totalPages: Math.max(1, Math.ceil(Number(countRows[0]?.total || 0) / Number(limit))),
    },
  };
}

async function listCustomers({ page = 1, limit = 20, q = null } = {}) {
  const conditions = ["u.role = 'customer'"];
  const params = [];
  if (q) {
    conditions.push('(u.full_name LIKE ? OR u.email LIKE ?)');
    const like = `%${q}%`;
    params.push(like, like);
  }
  const whereSql = `WHERE ${conditions.join(' AND ')}`;
  const offset = (Number(page) - 1) * Number(limit);

  const countRows = await db.query(`SELECT COUNT(*) AS total FROM users u ${whereSql}`, params);
  const items = await db.query(
    `SELECT u.id, u.full_name, u.email, u.phone, u.is_email_verified, u.is_active, u.created_at, u.last_login_at,
            COUNT(o.id) AS order_count,
            COALESCE(SUM(CASE WHEN o.status != 'cancelled' THEN o.total_amount ELSE 0 END), 0) AS total_spent
     FROM users u
     LEFT JOIN orders o ON o.user_id = u.id
     ${whereSql}
     GROUP BY u.id
     ORDER BY u.created_at DESC
     LIMIT ${Number(limit)} OFFSET ${Number(offset)}`,
    params
  );
  return {
    items,
    pagination: {
      page: Number(page),
      limit: Number(limit),
      total: Number(countRows[0]?.total || 0),
      totalPages: Math.max(1, Math.ceil(Number(countRows[0]?.total || 0) / Number(limit))),
    },
  };
}

async function listCoupons() {
  return db.query('SELECT * FROM coupons ORDER BY id DESC');
}

async function createCoupon(data) {
  const result = await db.query(
    `INSERT INTO coupons (code, description, discount_type, discount_value, min_order_amount, max_discount_amount, usage_limit, starts_at, expires_at, is_active)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      data.code,
      data.description || null,
      data.discountType,
      data.discountValue,
      data.minOrderAmount || 0,
      data.maxDiscountAmount || null,
      data.usageLimit || null,
      data.startsAt || null,
      data.expiresAt || null,
      data.isActive !== false ? 1 : 0,
    ]
  );
  const rows = await db.query('SELECT * FROM coupons WHERE id = ? LIMIT 1', [result.insertId]);
  return rows[0];
}

async function toggleCoupon(id, isActive) {
  await db.query('UPDATE coupons SET is_active = ? WHERE id = ?', [isActive ? 1 : 0, id]);
}

async function deleteCoupon(id) {
  await db.query('DELETE FROM coupons WHERE id = ?', [id]);
}

async function listBanners({ activeOnly = false, placement = null } = {}) {
  const conditions = [];
  const params = [];
  if (activeOnly) conditions.push('is_active = 1');
  if (placement) {
    conditions.push('placement = ?');
    params.push(placement);
  }
  const whereSql = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  return db.query(`SELECT * FROM banners ${whereSql} ORDER BY sort_order ASC, id DESC`, params);
}

async function createBanner(data) {
  const result = await db.query(
    `INSERT INTO banners (title, subtitle, placement, image_url, cta_label, cta_link, sort_order, is_active)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      data.title,
      data.subtitle || null,
      data.placement || 'editorial',
      data.imageUrl || null,
      data.ctaLabel || null,
      data.ctaLink || null,
      data.sortOrder || 0,
      data.isActive !== false ? 1 : 0,
    ]
  );
  const rows = await db.query('SELECT * FROM banners WHERE id = ? LIMIT 1', [result.insertId]);
  return rows[0];
}

async function deleteBanner(id) {
  await db.query('DELETE FROM banners WHERE id = ?', [id]);
}

async function listAllReviews() {
  return db.query(
    `SELECT r.*, p.name AS product_name, p.slug AS product_slug, u.full_name AS customer_name, u.email AS customer_email
     FROM reviews r
     JOIN products p ON p.id = r.product_id
     JOIN users u ON u.id = r.user_id
     ORDER BY r.created_at DESC`
  );
}

async function moderateReview(reviewId, status) {
  return db.withTransaction(async (conn) => {
    const [rows] = await conn.execute('SELECT product_id FROM reviews WHERE id = ? LIMIT 1', [reviewId]);
    if (!rows.length) return false;
    const productId = rows[0].product_id;
    await conn.execute('UPDATE reviews SET status = ? WHERE id = ?', [status, reviewId]);
    await conn.execute(
      `UPDATE products p
       SET rating_avg = COALESCE((SELECT ROUND(AVG(r.rating), 2) FROM reviews r WHERE r.product_id = p.id AND r.status = 'approved'), 0.00),
           review_count = (SELECT COUNT(*) FROM reviews r WHERE r.product_id = p.id AND r.status = 'approved')
       WHERE p.id = ?`,
      [productId]
    );
    return true;
  });
}

async function adjustInventory({ productId, variantId = null, quantityDelta, lowStockThreshold, note, adminUserId }) {
  return db.withTransaction(async (conn) => {
    if (variantId) {
      await conn.execute(
        'UPDATE product_variants SET stock_quantity = GREATEST(0, stock_quantity + ?) WHERE id = ? AND product_id = ?',
        [quantityDelta, variantId, productId]
      );
      const [existing] = await conn.execute(
        'SELECT id FROM inventory WHERE product_id = ? AND variant_id = ? LIMIT 1 FOR UPDATE',
        [productId, variantId]
      );
      if (existing.length) {
        await conn.execute(
          `UPDATE inventory
           SET quantity_on_hand = GREATEST(0, quantity_on_hand + ?),
               low_stock_threshold = COALESCE(?, low_stock_threshold)
           WHERE id = ?`,
          [quantityDelta, lowStockThreshold ?? null, existing[0].id]
        );
      } else {
        await conn.execute(
          `INSERT INTO inventory (product_id, variant_id, quantity_on_hand, quantity_reserved, low_stock_threshold)
           VALUES (?, ?, GREATEST(0, ?), 0, ?)`,
          [productId, variantId, quantityDelta, lowStockThreshold ?? 5]
        );
      }
    } else {
      await conn.execute(
        'UPDATE products SET stock_quantity = GREATEST(0, stock_quantity + ?) WHERE id = ?',
        [quantityDelta, productId]
      );
      const [existing] = await conn.execute(
        'SELECT id FROM inventory WHERE product_id = ? AND variant_id IS NULL LIMIT 1 FOR UPDATE',
        [productId]
      );
      if (existing.length) {
        await conn.execute(
          `UPDATE inventory
           SET quantity_on_hand = GREATEST(0, quantity_on_hand + ?),
               low_stock_threshold = COALESCE(?, low_stock_threshold)
           WHERE id = ?`,
          [quantityDelta, lowStockThreshold ?? null, existing[0].id]
        );
      } else {
        await conn.execute(
          `INSERT INTO inventory (product_id, variant_id, quantity_on_hand, quantity_reserved, low_stock_threshold)
           VALUES (?, NULL, GREATEST(0, ?), 0, ?)`,
          [productId, quantityDelta, lowStockThreshold ?? 5]
        );
      }
    }

    await conn.execute(
      `INSERT INTO inventory_movements (product_id, variant_id, movement_type, quantity_delta, reference_type, reference_id, note, created_by)
       VALUES (?, ?, 'manual_adjustment', ?, 'admin', ?, ?, ?)`,
      [
        productId,
        variantId ?? null,
        quantityDelta,
        adminUserId ?? null,
        note ?? 'Manual inventory adjustment',
        adminUserId ?? null,
      ]
    );
  });
}

async function logAdminActivity({ adminUserId, action, entityType, entityId = null, details = null, ipAddress = null }) {
  await db.query(
    `INSERT INTO admin_activity_logs (admin_user_id, action, entity_type, entity_id, details_json, ip_address)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [adminUserId, action, entityType, entityId, details ? JSON.stringify(details) : null, ipAddress]
  );
}

async function subscribeNewsletter(email) {
  await db.query(
    `INSERT INTO newsletter_subscribers (email, status)
     VALUES (?, 'subscribed')
     ON DUPLICATE KEY UPDATE status = 'subscribed'`,
    [email]
  );
}

module.exports = {
  getDashboardStats,
  listAllOrders,
  listCustomers,
  listCoupons,
  createCoupon,
  toggleCoupon,
  deleteCoupon,
  listBanners,
  createBanner,
  deleteBanner,
  listAllReviews,
  moderateReview,
  adjustInventory,
  logAdminActivity,
  subscribeNewsletter,
};
