const catalogService = require('../services/catalogService');
const adminRepository = require('../repositories/adminRepository');
const { parsePositiveInt } = require('../utils/params');
const { sendSuccess } = require('../utils/apiResponse');

async function getCategories(req, res, next) {
  try {
    const categories = await catalogService.listCategories({
      department: req.query.department || null,
    });
    return sendSuccess(res, { data: { categories } });
  } catch (err) {
    return next(err);
  }
}

async function getProducts(req, res, next) {
  try {
    const result = await catalogService.listProducts(req.query);
    return sendSuccess(res, {
      data: { products: result.items },
      meta: { pagination: result.pagination },
    });
  } catch (err) {
    return next(err);
  }
}

async function getSearchSuggestions(req, res, next) {
  try {
    const suggestions = await catalogService.searchSuggestions(req.query.q || '');
    return sendSuccess(res, { data: { suggestions } });
  } catch (err) {
    return next(err);
  }
}

async function getProductBySlug(req, res, next) {
  try {
    const detail = await catalogService.getProductDetail(req.params.slug);
    return sendSuccess(res, { data: detail });
  } catch (err) {
    return next(err);
  }
}

async function createReview(req, res, next) {
  try {
    const productId = parsePositiveInt(req.params.id, 'product id');
    const reviews = await catalogService.submitReview({
      productId,
      userId: req.user.id,
      ...req.body,
    });
    return sendSuccess(res, {
      statusCode: 201,
      message: 'Review submitted successfully.',
      data: { reviews },
    });
  } catch (err) {
    return next(err);
  }
}

async function getActiveBanners(req, res, next) {
  try {
    const banners = await adminRepository.listBanners({
      activeOnly: true,
      placement: req.query.placement || null,
    });
    return sendSuccess(res, { data: { banners } });
  } catch (err) {
    return next(err);
  }
}

async function subscribeNewsletter(req, res, next) {
  try {
    await adminRepository.subscribeNewsletter(req.body.email);
    return sendSuccess(res, {
      statusCode: 201,
      message: 'Subscribed to AURELIA & CO. dispatches.',
      data: { email: req.body.email },
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  getCategories,
  getProducts,
  getSearchSuggestions,
  getProductBySlug,
  createReview,
  getActiveBanners,
  subscribeNewsletter,
};
