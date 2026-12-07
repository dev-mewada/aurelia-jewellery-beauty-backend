const categoryRepository = require('../repositories/categoryRepository');
const productRepository = require('../repositories/productRepository');
const reviewRepository = require('../repositories/reviewRepository');
const AppError = require('../utils/AppError');

function slugify(text) {
  return String(text || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

async function listCategories(options) {
  return categoryRepository.listCategories(options);
}

async function createCategory(data) {
  const slug = data.slug ? slugify(data.slug) : slugify(data.name);
  return categoryRepository.createCategory({ ...data, slug });
}

async function updateCategory(id, data) {
  const existing = await categoryRepository.findById(id);
  if (!existing) throw new AppError('Category not found.', 404, 'CATEGORY_NOT_FOUND');
  const nextData = { ...data };
  if (data.slug) nextData.slug = slugify(data.slug);
  return categoryRepository.updateCategory(id, nextData);
}

async function deleteCategory(id) {
  const existing = await categoryRepository.findById(id);
  if (!existing) throw new AppError('Category not found.', 404, 'CATEGORY_NOT_FOUND');
  return categoryRepository.deleteCategory(id);
}

async function listProducts(filters, options) {
  return productRepository.listProducts(filters, options);
}

async function searchSuggestions(q) {
  if (!q || q.trim().length < 2) return [];
  return productRepository.searchSuggestions(q.trim());
}

async function getProductDetail(slug) {
  const product = await productRepository.findBySlug(slug);
  if (!product) throw new AppError('Product not found.', 404, 'PRODUCT_NOT_FOUND');

  await productRepository.incrementViewCount(product.id).catch(() => {});
  const [relatedProducts, reviews] = await Promise.all([
    productRepository.listRelatedProducts(product, 4),
    reviewRepository.listApprovedForProduct(product.id),
  ]);

  return {
    product,
    relatedProducts,
    reviews,
  };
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
  return productRepository.findById(id);
}

async function deleteProduct(id) {
  const ok = await productRepository.deactivateOrDeleteProduct(id);
  if (!ok) throw new AppError('Product not found.', 404, 'PRODUCT_NOT_FOUND');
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
