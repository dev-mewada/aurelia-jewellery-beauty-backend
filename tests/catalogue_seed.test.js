import { describe, it, expect, vi } from 'vitest';
const {
  ALL_CATEGORY_DEFS,
  PARENT_CATEGORY_SLUGS,
  generateProductionCatalogue,
} = require('../src/seeds/productionCatalogueData');
const {
  analyzeCatalogueSeed,
  applyCatalogueSeed,
} = require('../scripts/seedProductionCatalogue');
const env = require('../src/config/env');

describe('Production Catalogue Data & Idempotent Seeding', () => {
  it('generates at least 20 active unique products for every one of the 30 leaf categories', () => {
    const catalogue = generateProductionCatalogue();
    const expectedLeafSlugs = Object.keys(ALL_CATEGORY_DEFS);

    expect(expectedLeafSlugs.length).toBe(30);
    expect(catalogue.length).toBe(expectedLeafSlugs.length * 20);

    const byCategory = new Map();
    const seenSkus = new Set();
    const seenSlugs = new Set();
    const seenVariantSkus = new Set();

    for (const product of catalogue) {
      byCategory.set(product.categorySlug, (byCategory.get(product.categorySlug) || 0) + 1);

      expect(seenSkus.has(product.sku)).toBe(false);
      seenSkus.add(product.sku);

      expect(seenSlugs.has(product.slug)).toBe(false);
      seenSlugs.add(product.slug);

      expect(product.isActive).toBe(true);
      expect(product.price).toBeGreaterThan(0);
      if (product.salePrice !== null) {
        expect(product.salePrice).toBeGreaterThan(0);
        expect(product.salePrice).toBeLessThan(product.price);
      }
      expect(product.stockQuantity).toBeGreaterThan(0);
      expect(product.shortDescription.length).toBeLessThanOrEqual(400);
      expect(product.seoTitle).toBeTruthy();
      expect(product.seoDescription).toBeTruthy();

      expect(product.images.length).toBeGreaterThanOrEqual(3);
      for (const img of product.images) {
        expect(img.imageUrl.startsWith('https://')).toBe(true);
        expect(img.imageUrl.length).toBeLessThanOrEqual(600);
        expect(img.imageUrl.toLowerCase()).not.toContain('.svg');
      }

      expect(product.variants.length).toBeGreaterThanOrEqual(2);
      for (const v of product.variants) {
        expect(seenVariantSkus.has(v.sku)).toBe(false);
        seenVariantSkus.add(v.sku);
      }
    }

    for (const slug of expectedLeafSlugs) {
      expect(byCategory.get(slug)).toBeGreaterThanOrEqual(20);
    }
  });

  it('halts cleanly in dry-run and apply modes when schema tables do not exist yet', async () => {
    const emptyDb = {
      query: vi.fn(async (sql) => {
        if (sql === 'SHOW TABLES') return [];
        return [];
      }),
    };

    const dryRun = await analyzeCatalogueSeed({ db: emptyDb });
    expect(dryRun.status).toBe('blocked_migrations_missing');
    expect(dryRun.schemaReady).toBe(false);
    expect(dryRun.readyToApply).toBe(false);
    expect(dryRun.plannedSummary.totalPlannedProducts).toBe(600);

    await expect(applyCatalogueSeed({ db: emptyDb })).rejects.toMatchObject({
      code: 'SCHEMA_NOT_MIGRATED',
    });
  });

  it('inserts 600 products on first apply and skips duplicates cleanly on second apply (idempotent)', async () => {
    const allCategorySlugs = [
      ...PARENT_CATEGORY_SLUGS.map((slug) => ({ slug, department: slug, name: slug.toUpperCase() })),
      ...Object.entries(ALL_CATEGORY_DEFS).map(([slug, def]) => ({
        slug,
        department: def.department,
        name: def.categoryLabel,
      })),
    ].map((c, idx) => ({ id: idx + 1, ...c, is_active: 1 }));

    const insertedProducts = [];
    const insertedImages = [];
    const insertedVariants = [];

    const mockConn = {
      query: vi.fn(async (sql) => {
        if (sql.includes('FROM categories')) return [allCategorySlugs];
        if (sql.includes('SELECT sku, slug FROM products')) return [insertedProducts];
        return [[]];
      }),
      execute: vi.fn(async (sql, params) => {
        if (sql.startsWith('INSERT INTO products')) {
          const id = insertedProducts.length + 1;
          insertedProducts.push({
            id,
            name: params[0],
            slug: params[1],
            sku: params[2],
            category_id: params[5],
            subcategory_id: params[6],
            is_active: params[23],
          });
          return [{ insertId: id }];
        }
        if (sql.startsWith('INSERT INTO product_images')) {
          insertedImages.push(params);
          return [{ insertId: insertedImages.length }];
        }
        if (sql.startsWith('INSERT INTO product_variants')) {
          insertedVariants.push(params);
          return [{ insertId: insertedVariants.length }];
        }
        return [{ insertId: 1 }];
      }),
    };

    const statefulDb = {
      query: vi.fn(async (sql) => {
        if (sql === 'SHOW TABLES') {
          return [
            { Tables_in_db: 'categories' },
            { Tables_in_db: 'products' },
            { Tables_in_db: 'product_images' },
            { Tables_in_db: 'product_variants' },
            { Tables_in_db: 'inventory' },
            { Tables_in_db: 'inventory_movements' },
          ];
        }
        if (sql.includes('FROM categories c')) {
          return allCategorySlugs.map((c) => ({
            ...c,
            active_count: insertedProducts.filter(
              (p) => p.is_active === 1 && (p.category_id === c.id || p.subcategory_id === c.id)
            ).length,
          }));
        }
        if (sql.includes('SELECT id, sku, slug FROM products')) {
          return insertedProducts;
        }
        return [];
      }),
      withTransaction: vi.fn(async (fn) => fn(mockConn)),
    };

    const preAnalysis = await analyzeCatalogueSeed({ db: statefulDb });
    expect(preAnalysis.readyToApply).toBe(true);
    expect(preAnalysis.toInsertCount).toBe(600);
    expect(preAnalysis.underMinimumAfterSeed).toEqual([]);

    const firstApply = await applyCatalogueSeed({ db: statefulDb });
    expect(firstApply.inserted).toBe(600);
    expect(firstApply.skipped).toBe(0);
    expect(firstApply.imagesInserted).toBe(1800);
    expect(firstApply.variantsInserted).toBe(1200);
    expect(firstApply.postCheckUnderMinimum).toEqual([]);

    const secondApply = await applyCatalogueSeed({ db: statefulDb });
    expect(secondApply.inserted).toBe(0);
    expect(secondApply.skipped).toBe(600);
    expect(insertedProducts.length).toBe(600);
  });

  it('resolves SSL CA certificates from DB_CA_CERT_PEM and DB_CA_CERT_BASE64 env strings', () => {
    const samplePem = '-----BEGIN CERTIFICATE-----\nTESTCERTDATA\n-----END CERTIFICATE-----';
    const sampleB64 = Buffer.from(samplePem, 'utf8').toString('base64');

    const sslFromPem = env.getDbSslOptions({
      db: { ssl: true, caCertPem: samplePem, caCertBase64: '', caCertPath: '' },
    });
    expect(sslFromPem.ca).toBe(samplePem);
    expect(sslFromPem.rejectUnauthorized).toBe(true);

    const sslFromBase64 = env.getDbSslOptions({
      db: { ssl: true, caCertPem: '', caCertBase64: sampleB64, caCertPath: '' },
    });
    expect(sslFromBase64.ca).toBe(samplePem);
    expect(sslFromBase64.minVersion).toBe('TLSv1.2');
  });

  it('supports parent department category slugs in productRepository.listProducts', async () => {
    const productRepository = require('../src/repositories/productRepository');
    const db = require('../src/config/db');
    const spy = vi.spyOn(db, 'query').mockImplementation(async (sql) => {
      if (sql.includes('COUNT(*) AS total')) return [{ total: 0 }];
      return [];
    });

    await productRepository.listProducts({ category: 'jewellery', page: 1, limit: 12 });
    const countCall = spy.mock.calls.find(([sql]) => sql.includes('COUNT(*) AS total'));
    expect(countCall[0]).toContain('(c.slug = ? OR sc.slug = ? OR c.department = ?)');
    expect(countCall[1]).toEqual(['jewellery', 'jewellery', 'jewellery']);

    spy.mockRestore();
  });
});
