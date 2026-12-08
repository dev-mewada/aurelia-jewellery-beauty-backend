const db = require('../config/db');

function parseJsonSafe(val, fallback) {
  if (val === null || val === undefined) return fallback;
  if (typeof val === 'object') return val;
  try {
    return JSON.parse(val);
  } catch {
    return fallback;
  }
}

const COMPACT_PRODUCT_COLUMNS = `
  p.id, p.name, p.slug, p.sku, p.short_description, p.category_id, p.subcategory_id,
  p.brand, p.price, p.sale_price, p.stock_quantity, p.color, p.size, p.material,
  p.weight, p.skin_type, p.is_featured, p.is_best_seller, p.is_new_arrival,
  p.is_active, p.rating_avg, p.review_count, p.view_count, p.created_at, p.updated_at
`.trim();

function mapProductRow(row) {
  if (!row) return null;
  return {
    ...row,
    price: Number(row.price),
    sale_price: row.sale_price !== null ? Number(row.sale_price) : null,
    rating_avg: Number(row.rating_avg || 0),
    attributes: parseJsonSafe(row.attributes_json, {}),
    tags: parseJsonSafe(row.tags_json, []),
    is_featured: Boolean(row.is_featured),
    is_best_seller: Boolean(row.is_best_seller),
    is_new_arrival: Boolean(row.is_new_arrival),
    is_active: Boolean(row.is_active),
  };
}

async function attachMediaAndVariants(products, { maxImagesPerProduct = null } = {}) {
  if (!products.length) return [];
  const ids = products.map((p) => p.id);
  const placeholders = ids.map(() => '?').join(',');

  const [images, variants] = await Promise.all([
    db.query(
      `SELECT id, product_id, image_url, alt_text, is_primary, sort_order
       FROM product_images WHERE product_id IN (${placeholders})
       ORDER BY is_primary DESC, sort_order ASC, id ASC`,
      ids
    ),
    db.query(
      `SELECT id, product_id, sku, variant_name, color, size, material, weight, price, sale_price, stock_quantity, is_active
       FROM product_variants WHERE product_id IN (${placeholders})
       ORDER BY id ASC`,
      ids
    ),
  ]);

  const imgMap = new Map();
  images.forEach((img) => {
    if (!imgMap.has(img.product_id)) imgMap.set(img.product_id, []);
    const bucket = imgMap.get(img.product_id);
    if (maxImagesPerProduct === null || bucket.length < maxImagesPerProduct) {
      bucket.push({ ...img, is_primary: Boolean(img.is_primary) });
    }
  });

  const varMap = new Map();
  variants.forEach((v) => {
    if (!varMap.has(v.product_id)) varMap.set(v.product_id, []);
    varMap.get(v.product_id).push({
      ...v,
      price: v.price !== null ? Number(v.price) : null,
      sale_price: v.sale_price !== null ? Number(v.sale_price) : null,
      is_active: Boolean(v.is_active),
    });
  });

  return products.map((p) => {
    const prodImages = imgMap.get(p.id) || [];
    return {
      ...mapProductRow(p),
      images: prodImages,
      primary_image: prodImages[0]?.image_url || null,
      variants: varMap.get(p.id) || [],
    };
  });
}

async function listProducts(
  filters = {},
  { includeInactive = false, compact = false, prioritizeDepartment = false } = {}
) {
  const {
    page = 1,
    limit = 12,
    q,
    category,
    department,
    minPrice,
    maxPrice,
    material,
    skinType,
    color,
    inStock,
    featured,
    bestSeller,
    newArrival,
    sort = 'newest',
  } = filters;

  const conditions = [];
  const params = [];

  if (!includeInactive) conditions.push('p.is_active = 1');

  if (q) {
    conditions.push(
      '(p.name LIKE ? OR p.short_description LIKE ? OR p.description LIKE ? OR p.material LIKE ? OR p.sku LIKE ?)'
    );
    const like = `%${q}%`;
    params.push(like, like, like, like, like);
  }
  const departmentSlugs = new Set(['jewellery', 'accessories', 'beauty']);
  if (category) {
    const normalizedCategory = String(category).trim().toLowerCase();
    if (departmentSlugs.has(normalizedCategory)) {
      conditions.push('(c.slug = ? OR sc.slug = ? OR c.department = ?)');
      params.push(category, category, normalizedCategory);
    } else {
      conditions.push('(c.slug = ? OR sc.slug = ?)');
      params.push(category, category);
    }
  }
  if (department) {
    conditions.push('c.department = ?');
    params.push(department);
  }
  if (minPrice !== undefined) {
    conditions.push('COALESCE(p.sale_price, p.price) >= ?');
    params.push(Number(minPrice));
  }
  if (maxPrice !== undefined) {
    conditions.push('COALESCE(p.sale_price, p.price) <= ?');
    params.push(Number(maxPrice));
  }
  if (material) {
    conditions.push('p.material LIKE ?');
    params.push(`%${material}%`);
  }
  if (skinType) {
    conditions.push('p.skin_type LIKE ?');
    params.push(`%${skinType}%`);
  }
  if (color) {
    conditions.push('p.color LIKE ?');
    params.push(`%${color}%`);
  }
  if (inStock === 'true') conditions.push('p.stock_quantity > 0');
  if (featured === 'true') conditions.push('p.is_featured = 1');
  if (bestSeller === 'true') conditions.push('p.is_best_seller = 1');
  if (newArrival === 'true') conditions.push('p.is_new_arrival = 1');

  const whereSql = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const sortMap = {
    newest: 'p.created_at DESC, p.id DESC',
    price_asc: 'COALESCE(p.sale_price, p.price) ASC, p.id DESC',
    price_desc: 'COALESCE(p.sale_price, p.price) DESC, p.id DESC',
    rating_desc: 'p.rating_avg DESC, p.review_count DESC',
    popular: 'p.is_best_seller DESC, p.view_count DESC, p.rating_avg DESC',
  };
  const baseOrderSql = sortMap[sort] || sortMap.newest;
  const useDeptPriority = prioritizeDepartment || filters.prioritizeDepartment === 'true';
  const orderSql = useDeptPriority
    ? `CASE c.department WHEN 'jewellery' THEN 0 WHEN 'accessories' THEN 1 WHEN 'beauty' THEN 2 ELSE 3 END ASC, ${baseOrderSql}`
    : baseOrderSql;
  const offset = (Number(page) - 1) * Number(limit);
  const selectColumns = compact ? COMPACT_PRODUCT_COLUMNS : 'p.*';

  const [countRows, rows] = await Promise.all([
    db.query(
      `SELECT COUNT(*) AS total
       FROM products p
       JOIN categories c ON c.id = p.category_id
       LEFT JOIN categories sc ON sc.id = p.subcategory_id
       ${whereSql}`,
      params
    ),
    db.query(
      `SELECT ${selectColumns}, c.name AS category_name, c.slug AS category_slug, c.department AS department,
              sc.name AS subcategory_name, sc.slug AS subcategory_slug
       FROM products p
       JOIN categories c ON c.id = p.category_id
       LEFT JOIN categories sc ON sc.id = p.subcategory_id
       ${whereSql}
       ORDER BY ${orderSql}
       LIMIT ${Number(limit)} OFFSET ${Number(offset)}`,
      params
    ),
  ]);
  const total = Number(countRows[0]?.total || 0);

  const items = await attachMediaAndVariants(rows, {
    maxImagesPerProduct: compact ? 2 : null,
  });
  return {
    items,
    pagination: {
      page: Number(page),
      limit: Number(limit),
      total,
      totalPages: Math.max(1, Math.ceil(total / Number(limit))),
    },
  };
}

async function searchSuggestions(q, limit = 6) {
  const like = `%${q}%`;
  const rows = await db.query(
    `SELECT p.id, p.name, p.slug, p.price, p.sale_price, c.name AS category_name,
            (SELECT image_url FROM product_images pi WHERE pi.product_id = p.id ORDER BY pi.is_primary DESC, pi.sort_order ASC LIMIT 1) AS primary_image
     FROM products p
     JOIN categories c ON c.id = p.category_id
     WHERE p.is_active = 1 AND (p.name LIKE ? OR p.short_description LIKE ? OR p.material LIKE ? OR c.name LIKE ?)
     ORDER BY p.is_featured DESC, p.view_count DESC
     LIMIT ${Number(limit)}`,
    [like, like, like, like]
  );
  return rows.map((r) => ({
    ...r,
    price: Number(r.price),
    sale_price: r.sale_price !== null ? Number(r.sale_price) : null,
  }));
}

async function findBySlug(slug, { includeInactive = false } = {}) {
  const rows = await db.query(
    `SELECT p.*, c.name AS category_name, c.slug AS category_slug, c.department AS department,
            sc.name AS subcategory_name, sc.slug AS subcategory_slug
     FROM products p
     JOIN categories c ON c.id = p.category_id
     LEFT JOIN categories sc ON sc.id = p.subcategory_id
     WHERE p.slug = ? ${includeInactive ? '' : 'AND p.is_active = 1'}
     LIMIT 1`,
    [slug]
  );
  if (!rows.length) return null;
  const [product] = await attachMediaAndVariants(rows);
  return product;
}

async function findById(id) {
  const rows = await db.query(
    `SELECT p.*, c.name AS category_name, c.slug AS category_slug, c.department AS department,
            sc.name AS subcategory_name, sc.slug AS subcategory_slug
     FROM products p
     JOIN categories c ON c.id = p.category_id
     LEFT JOIN categories sc ON sc.id = p.subcategory_id
     WHERE p.id = ? LIMIT 1`,
    [id]
  );
  if (!rows.length) return null;
  const [product] = await attachMediaAndVariants(rows);
  return product;
}

async function incrementViewCount(productId) {
  await db.query('UPDATE products SET view_count = view_count + 1 WHERE id = ?', [productId]);
}

async function listRelatedProducts(product, limit = 4) {
  const rows = await db.query(
    `SELECT ${COMPACT_PRODUCT_COLUMNS}, c.name AS category_name, c.slug AS category_slug, c.department AS department,
            sc.name AS subcategory_name, sc.slug AS subcategory_slug
     FROM products p
     JOIN categories c ON c.id = p.category_id
     LEFT JOIN categories sc ON sc.id = p.subcategory_id
     WHERE p.is_active = 1 AND p.id != ? AND (p.category_id = ? OR c.department = ?)
     ORDER BY (p.category_id = ?) DESC, p.is_best_seller DESC, p.rating_avg DESC
     LIMIT ${Number(limit)}`,
    [product.id, product.category_id, product.department, product.category_id]
  );
  return attachMediaAndVariants(rows, { maxImagesPerProduct: 2 });
}

async function createProduct(data, adminUserId = null) {
  return db.withTransaction(async (conn) => {
    const [result] = await conn.execute(
      `INSERT INTO products (
        name, slug, sku, short_description, description, category_id, subcategory_id, brand,
        price, sale_price, stock_quantity, attributes_json, color, size, material, weight,
        skin_type, ingredients, usage_instructions, tags_json, is_featured, is_best_seller,
        is_new_arrival, is_active, seo_title, seo_description
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        data.name,
        data.slug,
        data.sku,
        data.shortDescription || null,
        data.description,
        data.categoryId,
        data.subcategoryId || null,
        data.brand || 'AURELIA & CO.',
        data.price,
        data.salePrice || null,
        data.stockQuantity || 0,
        data.attributes ? JSON.stringify(data.attributes) : null,
        data.color || null,
        data.size || null,
        data.material || null,
        data.weight || null,
        data.skinType || null,
        data.ingredients || null,
        data.usageInstructions || null,
        data.tags ? JSON.stringify(data.tags) : null,
        data.isFeatured ? 1 : 0,
        data.isBestSeller ? 1 : 0,
        data.isNewArrival ? 1 : 0,
        data.isActive ? 1 : 0,
        data.seoTitle || null,
        data.seoDescription || null,
      ]
    );
    const productId = result.insertId;

    await conn.execute(
      `INSERT INTO inventory (product_id, variant_id, quantity_on_hand, quantity_reserved, low_stock_threshold)
       VALUES (?, NULL, ?, 0, 5)`,
      [productId, data.stockQuantity || 0]
    );

    if (data.stockQuantity > 0) {
      await conn.execute(
        `INSERT INTO inventory_movements (product_id, variant_id, movement_type, quantity_delta, reference_type, reference_id, note, created_by)
         VALUES (?, NULL, 'restock', ?, 'product_create', ?, 'Initial stock on product creation', ?)`,
        [productId, data.stockQuantity, productId, adminUserId]
      );
    }

    if (Array.isArray(data.images)) {
      for (let i = 0; i < data.images.length; i += 1) {
        const img = data.images[i];
        await conn.execute(
          `INSERT INTO product_images (product_id, image_url, alt_text, is_primary, sort_order)
           VALUES (?, ?, ?, ?, ?)`,
          [productId, img.imageUrl, img.altText || data.name, img.isPrimary || i === 0 ? 1 : 0, img.sortOrder ?? i]
        );
      }
    }

    if (Array.isArray(data.variants)) {
      for (const v of data.variants) {
        const [vRes] = await conn.execute(
          `INSERT INTO product_variants (product_id, sku, variant_name, color, size, material, weight, price, sale_price, stock_quantity, is_active)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            productId,
            v.sku,
            v.variantName,
            v.color || null,
            v.size || null,
            v.material || null,
            v.weight || null,
            v.price || null,
            v.salePrice || null,
            v.stockQuantity || 0,
            v.isActive !== false ? 1 : 0,
          ]
        );
        await conn.execute(
          `INSERT INTO inventory (product_id, variant_id, quantity_on_hand, quantity_reserved, low_stock_threshold)
           VALUES (?, ?, ?, 0, 5)`,
          [productId, vRes.insertId, v.stockQuantity || 0]
        );
      }
    }

    return productId;
  });
}

async function updateProduct(productId, data) {
  return db.withTransaction(async (conn) => {
    const fieldMap = {
      name: 'name',
      slug: 'slug',
      sku: 'sku',
      shortDescription: 'short_description',
      description: 'description',
      categoryId: 'category_id',
      subcategoryId: 'subcategory_id',
      brand: 'brand',
      price: 'price',
      salePrice: 'sale_price',
      stockQuantity: 'stock_quantity',
      color: 'color',
      size: 'size',
      material: 'material',
      weight: 'weight',
      skinType: 'skin_type',
      ingredients: 'ingredients',
      usageInstructions: 'usage_instructions',
      isFeatured: 'is_featured',
      isBestSeller: 'is_best_seller',
      isNewArrival: 'is_new_arrival',
      isActive: 'is_active',
      seoTitle: 'seo_title',
      seoDescription: 'seo_description',
    };

    const sets = [];
    const params = [];

    Object.entries(fieldMap).forEach(([key, col]) => {
      if (data[key] !== undefined) {
        sets.push(`${col} = ?`);
        if (['isFeatured', 'isBestSeller', 'isNewArrival', 'isActive'].includes(key)) {
          params.push(data[key] ? 1 : 0);
        } else {
          params.push(data[key]);
        }
      }
    });

    if (data.attributes !== undefined) {
      sets.push('attributes_json = ?');
      params.push(data.attributes ? JSON.stringify(data.attributes) : null);
    }
    if (data.tags !== undefined) {
      sets.push('tags_json = ?');
      params.push(data.tags ? JSON.stringify(data.tags) : null);
    }

    if (sets.length) {
      params.push(productId);
      await conn.execute(`UPDATE products SET ${sets.join(', ')} WHERE id = ?`, params);
    }

    if (data.stockQuantity !== undefined) {
      const [existingInv] = await conn.execute(
        'SELECT id FROM inventory WHERE product_id = ? AND variant_id IS NULL LIMIT 1 FOR UPDATE',
        [productId]
      );
      if (existingInv.length) {
        await conn.execute('UPDATE inventory SET quantity_on_hand = ? WHERE id = ?', [
          data.stockQuantity,
          existingInv[0].id,
        ]);
      } else {
        await conn.execute(
          `INSERT INTO inventory (product_id, variant_id, quantity_on_hand, quantity_reserved, low_stock_threshold)
           VALUES (?, NULL, ?, 0, 5)`,
          [productId, data.stockQuantity]
        );
      }
    }

    if (Array.isArray(data.images)) {
      await conn.execute('DELETE FROM product_images WHERE product_id = ?', [productId]);
      for (let i = 0; i < data.images.length; i += 1) {
        const img = data.images[i];
        await conn.execute(
          `INSERT INTO product_images (product_id, image_url, alt_text, is_primary, sort_order)
           VALUES (?, ?, ?, ?, ?)`,
          [productId, img.imageUrl, img.altText || '', img.isPrimary || i === 0 ? 1 : 0, img.sortOrder ?? i]
        );
      }
    }

    if (Array.isArray(data.variants)) {
      await conn.execute('DELETE FROM product_variants WHERE product_id = ?', [productId]);
      for (const v of data.variants) {
        const [vRes] = await conn.execute(
          `INSERT INTO product_variants (product_id, sku, variant_name, color, size, material, weight, price, sale_price, stock_quantity, is_active)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            productId,
            v.sku,
            v.variantName,
            v.color || null,
            v.size || null,
            v.material || null,
            v.weight || null,
            v.price || null,
            v.salePrice || null,
            v.stockQuantity || 0,
            v.isActive !== false ? 1 : 0,
          ]
        );
        await conn.execute(
          `INSERT INTO inventory (product_id, variant_id, quantity_on_hand, quantity_reserved, low_stock_threshold)
           VALUES (?, ?, ?, 0, 5)`,
          [productId, vRes.insertId, v.stockQuantity || 0]
        );
      }
    }
  });
}

async function deactivateOrDeleteProduct(productId) {
  const result = await db.query('UPDATE products SET is_active = 0 WHERE id = ?', [productId]);
  return result.affectedRows > 0;
}

module.exports = {
  listProducts,
  searchSuggestions,
  findBySlug,
  findById,
  incrementViewCount,
  listRelatedProducts,
  createProduct,
  updateProduct,
  deactivateOrDeleteProduct,
  attachMediaAndVariants,
};
