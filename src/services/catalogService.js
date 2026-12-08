const categoryRepository = require('../repositories/categoryRepository');
const productRepository = require('../repositories/productRepository');
const reviewRepository = require('../repositories/reviewRepository');
const AppError = require('../utils/AppError');
const memoryCache = require('../utils/memoryCache');

function slugify(text) {
  return String(text || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

async function listCategories(options = {}) {
  if (options?.includeInactive) {
    return categoryRepository.listCategories(options);
  }
  const key = memoryCache.buildKey('categories', { department: options?.department || 'all' });
  return memoryCache.getOrSet(key, 120_000, () => categoryRepository.listCategories(options));
}

async function createCategory(data) {
  const slug = data.slug ? slugify(data.slug) : slugify(data.name);
  const created = await categoryRepository.createCategory({ ...data, slug });
  memoryCache.invalidateCatalog();
  return created;
}

async function updateCategory(id, data) {
  const existing = await categoryRepository.findById(id);
  if (!existing) throw new AppError('Category not found.', 404, 'CATEGORY_NOT_FOUND');
  const nextData = { ...data };
  if (data.slug) nextData.slug = slugify(data.slug);
  const updated = await categoryRepository.updateCategory(id, nextData);
  memoryCache.invalidateCatalog();
  return updated;
}

async function deleteCategory(id) {
  const existing = await categoryRepository.findById(id);
  if (!existing) throw new AppError('Category not found.', 404, 'CATEGORY_NOT_FOUND');
  const deleted = await categoryRepository.deleteCategory(id);
  memoryCache.invalidateCatalog();
  return deleted;
}

async function listProducts(filters, options = {}) {
  if (options?.includeInactive) {
    return productRepository.listProducts(filters, options);
  }
  const key = memoryCache.buildKey('products', {
    ...filters,
    compact: Boolean(options?.compact),
    prioritizeDepartment: Boolean(options?.prioritizeDepartment || filters?.prioritizeDepartment === 'true'),
  });
  return memoryCache.getOrSet(key, 45_000, () => productRepository.listProducts(filters, options));
}

async function searchSuggestions(q) {
  if (!q || q.trim().length < 2) return [];
  const normalized = q.trim().toLowerCase();
  const key = memoryCache.buildKey('suggestions', { q: normalized });
  return memoryCache.getOrSet(key, 45_000, () => productRepository.searchSuggestions(q.trim()));
}

async function getProductDetail(slug) {
  const key = memoryCache.buildKey('product-detail', { slug });
  const detail = await memoryCache.getOrSet(key, 60_000, async () => {
    const product = await productRepository.findBySlug(slug);
    if (!product) throw new AppError('Product not found.', 404, 'PRODUCT_NOT_FOUND');

    const [relatedProducts, reviews] = await Promise.all([
      productRepository.listRelatedProducts(product, 4),
      reviewRepository.listApprovedForProduct(product.id),
    ]);

    return {
      product,
      relatedProducts,
      reviews,
    };
  });

  if (detail?.product?.id) {
    void productRepository.incrementViewCount(detail.product.id).catch(() => {});
  }

  return detail;
}

async function getProductById(id) {
  const product = await productRepository.findById(id);
  if (!product) throw new AppError('Product not found.', 404, 'PRODUCT_NOT_FOUND');
  return product;
}

async function createProduct(data, adminUserId) {
  const category = await categoryRepository.findById(data.categoryId);
  if (!category) throw new AppError('Selected category does not exist.', 400, 'INVALID_CATEGORY');

  if (data.salePrice && data.salePrice >= data.price) {
    throw new AppError('Sale price must be lower than regular price.', 400, 'INVALID_PRICE');
  }

  const baseSlug = data.slug ? slugify(data.slug) : slugify(data.name);
  const existingSlug = await productRepository.findBySlug(baseSlug, { includeInactive: true });
  const slug = existingSlug ? `${baseSlug}-${Date.now().toString(36)}` : baseSlug;

  const productId = await productRepository.createProduct({ ...data, slug }, adminUserId);
  memoryCache.invalidateCatalog();
  return productRepository.findById(productId);
}

async function updateProduct(id, data) {
  const existing = await productRepository.findById(id);
  if (!existing) throw new AppError('Product not found.', 404, 'PRODUCT_NOT_FOUND');

  const nextData = { ...data };
  if (data.slug) nextData.slug = slugify(data.slug);
  const effectiveRegularPrice = nextData.price ?? existing.price;
  if (nextData.salePrice && nextData.salePrice >= effectiveRegularPrice) {
    throw new AppError('Sale price must be lower than regular price.', 400, 'INVALID_PRICE');
  }

  await productRepository.updateProduct(id, nextData);
  memoryCache.invalidateCatalog();
  return productRepository.findById(id);
}

async function deleteProduct(id) {
  const ok = await productRepository.deactivateOrDeleteProduct(id);
  if (!ok) throw new AppError('Product not found.', 404, 'PRODUCT_NOT_FOUND');
  memoryCache.invalidateCatalog();
  return { deactivated: true };
}

async function submitReview({ productId, userId, rating, title, comment }) {
  const product = await productRepository.findById(productId);
  if (!product || !product.is_active) {
    throw new AppError('Product not found.', 404, 'PRODUCT_NOT_FOUND');
  }
  const isVerifiedPurchase = await reviewRepository.hasPurchasedProduct(userId, productId);
  await reviewRepository.upsertReview({
    productId,
    userId,
    rating,
    title,
    comment,
    isVerifiedPurchase,
  });
  memoryCache.invalidateCatalog();
  return reviewRepository.listApprovedForProduct(productId);
}

module.exports = {
  listCategories,
  createCategory,
  updateCategory,
  deleteCategory,
  listProducts,
  searchSuggestions,
  getProductDetail,
  getProductById,
  createProduct,
  updateProduct,
  deleteProduct,
  submitReview,
};
