const crypto = require('crypto');
const db = require('../config/db');
const AppError = require('../utils/AppError');

function generateOrderNumber() {
  const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `AUR-${stamp}-${rand}`;
}

async function findActiveCoupon(code, conn = null) {
  const exec = conn ? async (sql, params) => (await conn.execute(sql, params))[0] : db.query;
  const rows = await exec(
    `SELECT * FROM coupons
     WHERE code = ? AND is_active = 1
       AND (starts_at IS NULL OR starts_at <= NOW())
       AND (expires_at IS NULL OR expires_at >= NOW())
     LIMIT 1 ${conn ? 'FOR UPDATE' : ''}`,
    [code]
  );
  return rows[0] || null;
}

function computeCouponDiscount(coupon, subtotal) {
  if (!coupon) return 0;
  if (coupon.usage_limit !== null && Number(coupon.used_count) >= Number(coupon.usage_limit)) {
    throw new AppError('This coupon has reached its redemption limit.', 400, 'COUPON_LIMIT_REACHED');
  }
  if (subtotal < Number(coupon.min_order_amount || 0)) {
    throw new AppError(
      `Minimum order amount of ₹${Number(coupon.min_order_amount).toFixed(2)} required for coupon ${coupon.code}.`,
      400,
      'COUPON_MIN_ORDER'
    );
  }
  let discount =
    coupon.discount_type === 'percentage'
      ? (subtotal * Number(coupon.discount_value)) / 100
      : Number(coupon.discount_value);
  if (coupon.max_discount_amount !== null) {
    discount = Math.min(discount, Number(coupon.max_discount_amount));
  }
  return Number(Math.min(discount, subtotal).toFixed(2));
}

async function createOrderFromCart({ userId, shippingAddress, couponCode, paymentMethod, customerNotes }) {
  return db.withTransaction(async (conn) => {
    const [cartRows] = await conn.execute('SELECT id FROM carts WHERE user_id = ? LIMIT 1', [userId]);
    if (!cartRows.length) {
      throw new AppError('Your shopping bag is empty.', 400, 'EMPTY_CART');
    }
    const cartId = cartRows[0].id;

    const [cartItems] = await conn.execute(
      `SELECT ci.id, ci.product_id, ci.variant_id, ci.quantity,
              p.name, p.sku, p.price, p.sale_price, p.stock_quantity, p.is_active,
              pv.variant_name, pv.sku AS variant_sku, pv.price AS variant_price,
              pv.sale_price AS variant_sale_price, pv.stock_quantity AS variant_stock,
              pv.is_active AS variant_is_active,
              (SELECT image_url FROM product_images pi WHERE pi.product_id = p.id ORDER BY pi.is_primary DESC, pi.sort_order ASC LIMIT 1) AS image_url
       FROM cart_items ci
       JOIN products p ON p.id = ci.product_id
       LEFT JOIN product_variants pv ON pv.id = ci.variant_id
       WHERE ci.cart_id = ?
       FOR UPDATE`,
      [cartId]
    );

    if (!cartItems.length) {
      throw new AppError('Your shopping bag is empty.', 400, 'EMPTY_CART');
    }

    let subtotal = 0;
    const snapshots = [];

    for (const item of cartItems) {
      if (!item.is_active || (item.variant_id !== null && !item.variant_is_active)) {
        throw new AppError(`"${item.name}" is no longer available.`, 400, 'PRODUCT_UNAVAILABLE');
      }
      const available =
        item.variant_id !== null ? Number(item.variant_stock) : Number(item.stock_quantity);
      if (available < Number(item.quantity)) {
        throw new AppError(
          `Insufficient stock for "${item.name}". Available: ${available}.`,
          409,
          'OUT_OF_STOCK'
        );
      }

      const base = item.variant_price !== null ? Number(item.variant_price) : Number(item.price);
      const sale =
        item.variant_id !== null
          ? item.variant_sale_price !== null
            ? Number(item.variant_sale_price)
            : null
          : item.sale_price !== null
          ? Number(item.sale_price)
          : null;
      const unitPrice = sale !== null && sale < base ? sale : base;
      const lineTotal = Number((unitPrice * Number(item.quantity)).toFixed(2));
      subtotal += lineTotal;

      snapshots.push({
        productId: item.product_id,
        variantId: item.variant_id,
        name: item.name,
        sku: item.variant_sku || item.sku,
        variantLabel: item.variant_name || null,
        imageUrl: item.image_url || null,
        unitPrice,
        quantity: Number(item.quantity),
        lineTotal,
      });
    }

    subtotal = Number(subtotal.toFixed(2));

    let coupon = null;
    let discountAmount = 0;
    if (couponCode) {
      coupon = await findActiveCoupon(couponCode, conn);
      if (!coupon) {
        throw new AppError('Invalid or expired coupon code.', 400, 'INVALID_COUPON');
      }
      discountAmount = computeCouponDiscount(coupon, subtotal);
    }

    const discountedSubtotal = Math.max(0, subtotal - discountAmount);
    const shippingAmount = discountedSubtotal >= 2999 ? 0 : 149;
    const taxAmount = Number((discountedSubtotal * 0.03).toFixed(2));
    const totalAmount = Number((discountedSubtotal + shippingAmount + taxAmount).toFixed(2));

    const orderNumber = generateOrderNumber();
    const [orderRes] = await conn.execute(
      `INSERT INTO orders (
        order_number, user_id, status, payment_method, payment_status,
        subtotal_amount, discount_amount, shipping_amount, tax_amount, total_amount,
        coupon_id, coupon_code, shipping_name, shipping_phone, shipping_line1, shipping_line2,
        shipping_city, shipping_state, shipping_postal_code, shipping_country, customer_notes
      ) VALUES (?, ?, 'pending', ?, 'pending', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        orderNumber,
        userId,
        paymentMethod,
        subtotal,
        discountAmount,
        shippingAmount,
        taxAmount,
        totalAmount,
        coupon ? coupon.id : null,
        coupon ? coupon.code : null,
        shippingAddress.recipient_name || shippingAddress.recipientName,
        shippingAddress.phone,
        shippingAddress.line1,
        shippingAddress.line2 || null,
        shippingAddress.city,
        shippingAddress.state,
        shippingAddress.postal_code || shippingAddress.postalCode,
        shippingAddress.country || 'India',
        customerNotes || null,
      ]
    );
    const orderId = orderRes.insertId;

    for (const snap of snapshots) {
      await conn.execute(
        `INSERT INTO order_items (
          order_id, product_id, variant_id, product_name_snapshot, sku_snapshot,
          variant_label_snapshot, image_url_snapshot, unit_price, quantity, line_total
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          orderId,
          snap.productId,
          snap.variantId,
          snap.name,
          snap.sku,
          snap.variantLabel,
          snap.imageUrl,
          snap.unitPrice,
          snap.quantity,
          snap.lineTotal,
        ]
      );

      if (snap.variantId) {
        await conn.execute(
          'UPDATE product_variants SET stock_quantity = stock_quantity - ? WHERE id = ?',
          [snap.quantity, snap.variantId]
        );
        await conn.execute(
          'UPDATE inventory SET quantity_on_hand = GREATEST(0, quantity_on_hand - ?) WHERE product_id = ? AND variant_id = ?',
          [snap.quantity, snap.productId, snap.variantId]
        );
      } else {
        await conn.execute(
          'UPDATE products SET stock_quantity = stock_quantity - ? WHERE id = ?',
          [snap.quantity, snap.productId]
        );
        await conn.execute(
          'UPDATE inventory SET quantity_on_hand = GREATEST(0, quantity_on_hand - ?) WHERE product_id = ? AND variant_id IS NULL',
          [snap.quantity, snap.productId]
        );
      }

      await conn.execute(
        `INSERT INTO inventory_movements (product_id, variant_id, movement_type, quantity_delta, reference_type, reference_id, note, created_by)
         VALUES (?, ?, 'sale', ?, 'order', ?, ?, ?)`,
        [snap.productId, snap.variantId, -snap.quantity, orderId, `Order ${orderNumber}`, userId]
      );
    }

    await conn.execute(
      `INSERT INTO payments (order_id, provider, amount, currency, status)
       VALUES (?, ?, ?, 'INR', 'pending')`,
      [orderId, paymentMethod, totalAmount]
    );

    if (coupon) {
      await conn.execute('UPDATE coupons SET used_count = used_count + 1 WHERE id = ?', [coupon.id]);
      await conn.execute(
        'INSERT INTO coupon_usage (coupon_id, user_id, order_id, discount_applied) VALUES (?, ?, ?, ?)',
        [coupon.id, userId, orderId, discountAmount]
      );
    }

    await conn.execute('DELETE FROM cart_items WHERE cart_id = ?', [cartId]);

    const [createdRows] = await conn.execute('SELECT * FROM orders WHERE id = ? LIMIT 1', [orderId]);
    const [itemRows] = await conn.execute('SELECT * FROM order_items WHERE order_id = ?', [orderId]);
    return {
      ...createdRows[0],
      items: itemRows,
    };
  });
}

async function listOrdersByUser(userId) {
  const orders = await db.query(
    'SELECT * FROM orders WHERE user_id = ? ORDER BY created_at DESC, id DESC',
    [userId]
  );
  if (!orders.length) return [];
  const ids = orders.map((o) => o.id);
  const placeholders = ids.map(() => '?').join(',');
  const items = await db.query(
    `SELECT * FROM order_items WHERE order_id IN (${placeholders}) ORDER BY id ASC`,
    ids
  );
  const map = new Map();
  items.forEach((it) => {
    if (!map.has(it.order_id)) map.set(it.order_id, []);
    map.get(it.order_id).push(it);
  });
  return orders.map((o) => ({ ...o, items: map.get(o.id) || [] }));
}

async function findOrderById(orderId, userId = null) {
  const rows = await db.query(
    `SELECT o.*, u.full_name AS customer_name, u.email AS customer_email
     FROM orders o
     JOIN users u ON u.id = o.user_id
     WHERE o.id = ? ${userId ? 'AND o.user_id = ?' : ''} LIMIT 1`,
    userId ? [orderId, userId] : [orderId]
  );
  if (!rows.length) return null;
  const items = await db.query('SELECT * FROM order_items WHERE order_id = ? ORDER BY id ASC', [orderId]);
  const payments = await db.query('SELECT * FROM payments WHERE order_id = ? ORDER BY id DESC', [orderId]);
  return { ...rows[0], items, payments };
}

async function updateOrderStatus({ orderId, status, reason = null, actorUserId = null, restoreOnCancel = true }) {
  return db.withTransaction(async (conn) => {
    const [rows] = await conn.execute('SELECT * FROM orders WHERE id = ? LIMIT 1 FOR UPDATE', [orderId]);
    if (!rows.length) {
      throw new AppError('Order not found.', 404, 'ORDER_NOT_FOUND');
    }
    const order = rows[0];

    if (order.status === 'cancelled' && status !== 'cancelled') {
      throw new AppError('Cancelled orders cannot be transitioned back to active fulfillment.', 400, 'INVALID_ORDER_TRANSITION');
    }

    if (status === 'cancelled' && order.status !== 'cancelled' && restoreOnCancel) {
      const [items] = await conn.execute('SELECT * FROM order_items WHERE order_id = ?', [orderId]);
      for (const item of items) {
        if (item.variant_id) {
          await conn.execute(
            'UPDATE product_variants SET stock_quantity = stock_quantity + ? WHERE id = ?',
            [item.quantity, item.variant_id]
          );
          await conn.execute(
            'UPDATE inventory SET quantity_on_hand = quantity_on_hand + ? WHERE product_id = ? AND variant_id = ?',
            [item.quantity, item.product_id, item.variant_id]
          );
        } else {
          await conn.execute(
            'UPDATE products SET stock_quantity = stock_quantity + ? WHERE id = ?',
            [item.quantity, item.product_id]
          );
          await conn.execute(
            'UPDATE inventory SET quantity_on_hand = quantity_on_hand + ? WHERE product_id = ? AND variant_id IS NULL',
            [item.quantity, item.product_id]
          );
        }
        await conn.execute(
          `INSERT INTO inventory_movements (product_id, variant_id, movement_type, quantity_delta, reference_type, reference_id, note, created_by)
           VALUES (?, ?, 'cancel_restore', ?, 'order', ?, ?, ?)`,
          [
            item.product_id,
            item.variant_id,
            item.quantity,
            orderId,
            `Restored stock for cancelled order ${order.order_number}`,
            actorUserId,
          ]
        );
      }
    }

    const nextPaymentStatus =
      status === 'delivered' && order.payment_method === 'COD'
        ? 'paid'
        : order.payment_status;

    await conn.execute(
      'UPDATE orders SET status = ?, payment_status = ?, cancelled_reason = COALESCE(?, cancelled_reason) WHERE id = ?',
      [status, nextPaymentStatus, reason ?? null, orderId]
    );
    if (status === 'delivered' && order.payment_method === 'COD') {
      await conn.execute('UPDATE payments SET status = "captured" WHERE order_id = ?', [orderId]);
    }

    const [updated] = await conn.execute('SELECT * FROM orders WHERE id = ? LIMIT 1', [orderId]);
    return updated[0];
  });
}

module.exports = {
  findActiveCoupon,
  computeCouponDiscount,
  createOrderFromCart,
  listOrdersByUser,
  findOrderById,
  updateOrderStatus,
};
