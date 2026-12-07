const env = require('../src/config/env');
const defaultDb = require('../src/config/db');
const { generateProductionCatalogue, PARENT_CATEGORY_SLUGS } = require('../src/seeds/productionCatalogueData');

const REQUIRED_TABLES = [
  'categories',
  'products',
  'product_images',
  'product_variants',
  'inventory',
  'inventory_movements',
];

async function getDatabaseSchemaState(db) {
  const rows = await db.query('SHOW TABLES');
  const existingTables = rows.map((row) => Object.values(row)[0]).filter(Boolean);
  const existingSet = new Set(existingTables);
  const missingTables = REQUIRED_TABLES.filter((t) => !existingSet.has(t));
  return {
    existingTables,
    missingTables,
    schemaReady: missingTables.length === 0,
  };
}

function summarizePlannedCatalogue(catalogue) {
  const byCategory = {};
  const byDepartment = {};
  const skuSet = new Set();
  const slugSet = new Set();
  const duplicateSkus = [];
  const duplicateSlugs = [];

  for (const product of catalogue) {
    byCategory[product.categorySlug] = (byCategory[product.categorySlug] || 0) + 1;
    byDepartment[product.department] = (byDepartment[product.department] || 0) + 1;
    if (skuSet.has(product.sku)) duplicateSkus.push(product.sku);
    skuSet.add(product.sku);
    if (slugSet.has(product.slug)) duplicateSlugs.push(product.slug);
    slugSet.add(product.slug);
  }

  return {
    totalPlannedProducts: catalogue.length,
    uniqueSkus: skuSet.size,
    uniqueSlugs: slugSet.size,
    duplicateSkus,
    duplicateSlugs,
    leafCategoriesCount: Object.keys(byCategory).length,
    parentCategoriesCount: PARENT_CATEGORY_SLUGS.length,
    byDepartment,
    byCategory,
  };
}

async function analyzeCatalogueSeed({ db = defaultDb, catalogue = generateProductionCatalogue() } = {}) {
  const plannedSummary = summarizePlannedCatalogue(catalogue);
  const schemaState = await getDatabaseSchemaState(db);

  if (!schemaState.schemaReady) {
    return {
      status: 'blocked_migrations_missing',
      database: env.db.database,
      schemaReady: false,
      existingTables: schemaState.existingTables,
      missingTables: schemaState.missingTables,
      plannedSummary,
      readyToApply: false,
      message:
        'Database schema tables are not yet initialized in jewellery_beauty_store. Automated migrations are disabled by policy; approve and run npm run db:migrate and npm run db:seed before running --apply.',
    };
  }

  const categoryRows = await db.query(
    `SELECT c.id, c.department, c.name, c.slug, c.is_active,
            COUNT(DISTINCT CASE WHEN p.is_active = 1 THEN p.id END) AS active_count
     FROM categories c
     LEFT JOIN products p ON (p.category_id = c.id OR p.subcategory_id = c.id)
     GROUP BY c.id`
  );
  const categoryBySlug = new Map(categoryRows.map((c) => [c.slug, c]));

  const missingCategories = [
    ...new Set(catalogue.flatMap((p) => [p.categorySlug, p.parentSlug])),
  ].filter((slug) => !categoryBySlug.has(slug));

  const existingProducts = await db.query('SELECT id, sku, slug FROM products');
  const existingSkuSet = new Set(existingProducts.map((p) => p.sku));
  const existingSlugSet = new Set(existingProducts.map((p) => p.slug));

  let toInsertCount = 0;
  let skippedExistingCount = 0;
  const projectedByCategory = {};

  for (const row of categoryRows) {
    projectedByCategory[row.slug] = {
      name: row.name,
      department: row.department,
      existingActiveCount: Number(row.active_count || 0),
      plannedNewInserts: 0,
      projectedActiveCount: Number(row.active_count || 0),
    };
  }

  for (const item of catalogue) {
    if (existingSkuSet.has(item.sku) || existingSlugSet.has(item.slug)) {
      skippedExistingCount += 1;
      continue;
    }
    toInsertCount += 1;
    if (projectedByCategory[item.categorySlug]) {
      projectedByCategory[item.categorySlug].plannedNewInserts += 1;
      projectedByCategory[item.categorySlug].projectedActiveCount += 1;
    }
    if (projectedByCategory[item.parentSlug]) {
      projectedByCategory[item.parentSlug].plannedNewInserts += 1;
      projectedByCategory[item.parentSlug].projectedActiveCount += 1;
    }
  }

  const underMinimum = Object.entries(projectedByCategory)
    .filter(([, info]) => info.projectedActiveCount < 20)
    .map(([slug, info]) => ({ slug, projectedActiveCount: info.projectedActiveCount }));

  return {
    status: missingCategories.length ? 'blocked_taxonomy_missing' : 'ready',
    database: env.db.database,
    schemaReady: true,
    existingTables: schemaState.existingTables,
    missingCategories,
    existingProductsTotal: existingProducts.length,
    toInsertCount,
    skippedExistingCount,
    underMinimumAfterSeed: underMinimum,
    plannedSummary,
    projectedByCategory,
    readyToApply: missingCategories.length === 0,
  };
}

async function applyCatalogueSeed({ db = defaultDb, catalogue = generateProductionCatalogue() } = {}) {
  const analysis = await analyzeCatalogueSeed({ db, catalogue });
  if (!analysis.schemaReady) {
    const err = new Error(analysis.message);
    err.code = 'SCHEMA_NOT_MIGRATED';
    err.analysis = analysis;
    throw err;
  }
  if (!analysis.readyToApply) {
    const err = new Error(
      `Missing categories in DB: ${analysis.missingCategories.join(', ')}. Run npm run db:seed first.`
    );
    err.code = 'TAXONOMY_MISSING';
    err.analysis = analysis;
    throw err;
  }

  const summary = await db.withTransaction(async (conn) => {
    const [categories] = await conn.query('SELECT id, slug, department FROM categories');
    const categoryIdBySlug = new Map(categories.map((c) => [c.slug, Number(c.id)]));

    const [existingRows] = await conn.query('SELECT sku, slug FROM products');
    const existingSkus = new Set(existingRows.map((r) => r.sku));
    const existingSlugs = new Set(existingRows.map((r) => r.slug));

    let inserted = 0;
    let skipped = 0;
    let imagesInserted = 0;
    let variantsInserted = 0;

    for (const item of catalogue) {
      if (existingSkus.has(item.sku) || existingSlugs.has(item.slug)) {
        skipped += 1;
        continue;
      }

      const categoryId = categoryIdBySlug.get(item.categorySlug);
      const subcategoryId = item.parentSlug ? categoryIdBySlug.get(item.parentSlug) || null : null;
      if (!categoryId) {
        throw new Error(`Missing category ID for slug "${item.categorySlug}"`);
      }

      const [prodResult] = await conn.execute(
        `INSERT INTO products (
          name, slug, sku, short_description, description, category_id, subcategory_id, brand,
          price, sale_price, stock_quantity, attributes_json, color, size, material, weight,
          skin_type, ingredients, usage_instructions, tags_json,
          is_featured, is_best_seller, is_new_arrival, is_active, seo_title, seo_description
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          item.name,
          item.slug,
          item.sku,
          item.shortDescription,
          item.description,
          categoryId,
          subcategoryId,
          item.brand,
          item.price,
          item.salePrice,
          item.stockQuantity,
          JSON.stringify(item.attributes),
          item.color,
          item.size,
          item.material,
          item.weight,
          item.skinType,
          item.ingredients,
          item.usageInstructions,
          JSON.stringify(item.tags),
          item.isFeatured ? 1 : 0,
          item.isBestSeller ? 1 : 0,
          item.isNewArrival ? 1 : 0,
          item.isActive ? 1 : 0,
          item.seoTitle,
          item.seoDescription,
        ]
      );

      const productId = Number(prodResult.insertId);
      existingSkus.add(item.sku);
      existingSlugs.add(item.slug);
      inserted += 1;

      await conn.execute(
        `INSERT INTO inventory (product_id, variant_id, quantity_on_hand, quantity_reserved, low_stock_threshold)
         VALUES (?, NULL, ?, 0, 5)`,
        [productId, item.stockQuantity]
      );

      await conn.execute(
        `INSERT INTO inventory_movements (product_id, movement_type, quantity_delta, reference_type, note)
         VALUES (?, 'restock', ?, 'production_seed', ?)`,
        [productId, item.stockQuantity, `Additive production seed for ${item.sku}`]
      );

      for (const img of item.images) {
        await conn.execute(
          `INSERT INTO product_images (product_id, image_url, alt_text, is_primary, sort_order)
           VALUES (?, ?, ?, ?, ?)`,
          [productId, img.imageUrl, img.altText, img.isPrimary ? 1 : 0, img.sortOrder]
        );
        imagesInserted += 1;
      }

      for (const variant of item.variants) {
        await conn.execute(
          `INSERT INTO product_variants (product_id, sku, variant_name, color, size, material, weight, price, sale_price, stock_quantity, is_active)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            productId,
            variant.sku,
            variant.variantName,
            item.color,
            item.size,
            item.material,
            item.weight,
            variant.price,
            variant.salePrice,
            variant.stockQuantity,
            variant.isActive ? 1 : 0,
          ]
        );
        variantsInserted += 1;
      }
    }

    return { inserted, skipped, imagesInserted, variantsInserted };
  });

  const postCheck = await analyzeCatalogueSeed({ db, catalogue });
  return {
    status: 'applied',
    database: env.db.database,
    ...summary,
    postCheckUnderMinimum: postCheck.underMinimumAfterSeed,
    totalProductsNow: postCheck.existingProductsTotal,
  };
}

async function main() {
  if (env.db.database !== 'jewellery_beauty_store') {
    throw new Error(`Safety abort: expected database jewellery_beauty_store, got ${env.db.database}`);
  }

  const dbValidation = env.validateDatabaseConfig();
  if (!dbValidation.valid) {
    throw new Error(`Invalid DB configuration: ${dbValidation.errors.join(' ')}`);
  }

  const isApply = process.argv.includes('--apply');
  if (!isApply) {
    const analysis = await analyzeCatalogueSeed({ db: defaultDb });
    console.log(JSON.stringify({ mode: 'dry-run', ...analysis }, null, 2));
    await defaultDb.getPool().end();
    return;
  }

  const result = await applyCatalogueSeed({ db: defaultDb });
  console.log(JSON.stringify({ mode: 'apply', ...result }, null, 2));
  await defaultDb.getPool().end();
}

if (require.main === module) {
  main().catch(async (err) => {
    console.error(
      JSON.stringify(
        {
          error: err.message,
          code: err.code || 'SEED_ERROR',
          analysis: err.analysis || undefined,
        },
        null,
        2
      )
    );
    try {
      await defaultDb.getPool().end();
    } catch {
      // ignore close failure
    }
    process.exit(1);
  });
}

module.exports = {
  REQUIRED_TABLES,
  getDatabaseSchemaState,
  summarizePlannedCatalogue,
  analyzeCatalogueSeed,
  applyCatalogueSeed,
};
