const db = require('../config/db');

async function getOrCreateUserCart(userId) {
  const existing = await db.query('SELECT id FROM carts WHERE user_id = ? LIMIT 1', [userId]);
  if (existing.length) return existing[0].id;
  const result = await db.query('INSERT INTO carts (user_id) VALUES (?)', [userId]);
  return result.insertId;
}

async function getCartDetails(userId) {
  const joinedRows = await db.query(
    `SELECT c.id AS cart_id,
            ci.id AS item_id, ci.product_id, ci.variant_id, ci.quantity,
            p.name, p.slug, p.sku, p.price, p.sale_price, p.stock_quantity, p.is_active,
            pv.variant_name, pv.sku AS variant_sku, pv.price AS variant_price,
            pv.sale_price AS variant_sale_price, pv.stock_quantity AS variant_stock,
            (SELECT image_url FROM product_images pi WHERE pi.product_id = p.id ORDER BY pi.is_primary DESC, pi.sort_order ASC LIMIT 1) AS image_url
     FROM carts c
     LEFT JOIN cart_items ci ON ci.cart_id = c.id
     LEFT JOIN products p ON p.id = ci.product_id
     LEFT JOIN product_variants pv ON pv.id = ci.variant_id
     WHERE c.user_id = ?
     ORDER BY ci.id DESC`,
    [userId]
  );

  let cartId;
  let rows;
  if (!joinedRows.length) {
    const inserted = await db.query('INSERT INTO carts (user_id) VALUES (?)', [userId]);
    cartId = inserted.insertId;
    rows = [];
  } else {
    cartId = joinedRows[0].cart_id;
    rows = joinedRows.filter((row) => row.item_id !== null);
  }

  let subtotal = 0;
  let itemCount = 0;
  const items = rows.map((row) => {
    const unitBase = row.variant_price !== null ? Number(row.variant_price) : Number(row.price);
    const unitSale =
      row.variant_id !== null
        ? row.variant_sale_price !== null
          ? Number(row.variant_sale_price)
          : null
        : row.sale_price !== null
        ? Number(row.sale_price)
        : null;
    const effectivePrice = unitSale !== null && unitSale < unitBase ? unitSale : unitBase;
    const availableStock =
      row.variant_id !== null ? Number(row.variant_stock || 0) : Number(row.stock_quantity || 0);
    const lineTotal = Number((effectivePrice * Number(row.quantity)).toFixed(2));
    subtotal += lineTotal;
    itemCount += Number(row.quantity);

    return {
      item_id: row.item_id,
      product_id: row.product_id,
      variant_id: row.variant_id,
      name: row.name,
      slug: row.slug,
      sku: row.variant_sku || row.sku,
      variant_name: row.variant_name,
      image_url: row.image_url,
      unit_price: effectivePrice,
      original_price: unitBase,
      quantity: Number(row.quantity),
      available_stock: availableStock,
      is_active: Boolean(row.is_active),
      line_total: lineTotal,
    };
  });

  const shippingAmount = subtotal === 0 || subtotal >= 2999 ? 0 : 149;
  const taxAmount = Number((subtotal * 0.03).toFixed(2));
  const estimatedTotal = Number((subtotal + shippingAmount + taxAmount).toFixed(2));

  return {
    cartId,
    items,
    summary: {
      itemCount,
      subtotal: Number(subtotal.toFixed(2)),
      shippingAmount,
      taxAmount,
      estimatedTotal,
    },
  };
}

async function addItem(userId, { productId, variantId = null, quantity }) {
  const cartId = await getOrCreateUserCart(userId);
  if (variantId) {
    const existing = await db.query(
      'SELECT id, quantity FROM cart_items WHERE cart_id = ? AND product_id = ? AND variant_id = ? LIMIT 1',
      [cartId, productId, variantId]
    );
    if (existing.length) {
      await db.query('UPDATE cart_items SET quantity = LEAST(quantity + ?, 20) WHERE id = ?', [
        quantity,
        existing[0].id,
      ]);
      return;
    }
  } else {
    const existing = await db.query(
      'SELECT id, quantity FROM cart_items WHERE cart_id = ? AND product_id = ? AND variant_id IS NULL LIMIT 1',
      [cartId, productId]
    );
    if (existing.length) {
      await db.query('UPDATE cart_items SET quantity = LEAST(quantity + ?, 20) WHERE id = ?', [
        quantity,
        existing[0].id,
      ]);
      return;
    }
  }

  await db.query(
    'INSERT INTO cart_items (cart_id, product_id, variant_id, quantity) VALUES (?, ?, ?, ?)',
    [cartId, productId, variantId || null, quantity]
  );
}

async function findCartItem(userId, itemId) {
  const rows = await db.query(
    `SELECT ci.id, ci.product_id, ci.variant_id, ci.quantity
     FROM cart_items ci
     JOIN carts c ON c.id = ci.cart_id
     WHERE ci.id = ? AND c.user_id = ? LIMIT 1`,
    [itemId, userId]
  );
  return rows[0] || null;
}

async function updateItemQuantity(userId, itemId, quantity) {
  if (quantity <= 0) {
    return removeItem(userId, itemId);
  }
  const result = await db.query(
    `UPDATE cart_items ci
     JOIN carts c ON c.id = ci.cart_id
     SET ci.quantity = ?
     WHERE ci.id = ? AND c.user_id = ?`,
    [quantity, itemId, userId]
  );
  return result.affectedRows > 0;
}

async function removeItem(userId, itemId) {
  const result = await db.query(
    `DELETE ci FROM cart_items ci
     JOIN carts c ON c.id = ci.cart_id
     WHERE ci.id = ? AND c.user_id = ?`,
    [itemId, userId]
  );
  return result.affectedRows > 0;
}

async function clearCart(userId, conn = null) {
  const executor = conn ? conn.execute.bind(conn) : db.query;
  await executor(
    `DELETE ci FROM cart_items ci
     JOIN carts c ON c.id = ci.cart_id
     WHERE c.user_id = ?`,
    [userId]
  );
}

module.exports = {
  getOrCreateUserCart,
  getCartDetails,
  addItem,
  findCartItem,
  updateItemQuantity,
  removeItem,
  clearCart,
};
