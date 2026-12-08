const catalogService = require('../services/catalogService');
const adminRepository = require('../repositories/adminRepository');
const { parsePositiveInt } = require('../utils/params');
const { sendSuccess } = require('../utils/apiResponse');
const memoryCache = require('../utils/memoryCache');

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
    const result = await catalogService.listProducts(req.query, {
      compact: true,
      prioritizeDepartment: req.query.prioritizeDepartment === 'true',
    });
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
    const placement = req.query.placement || null;
    const key = memoryCache.buildKey('banners', { placement: placement || 'all' });
    const banners = await memoryCache.getOrSet(key, 120_000, () =>
      adminRepository.listBanners({
        activeOnly: true,
        placement,
      })
    );
    return sendSuccess(res, { data: { banners } });
  } catch (err) {
    return next(err);
  }
}

async function getHomeShowcase(_req, res, next) {
  try {
    const key = memoryCache.buildKey('home', { v: 1 });
    const home = await memoryCache.getOrSet(key, 60_000, async () => {
      const [categories, jewelleryRes, bestSellersRes, accessoriesRes, beautyRes, banners] =
        await Promise.all([
          catalogService.listCategories(),
          catalogService.listProducts({ department: 'jewellery', limit: 8 }, { compact: true }),
          catalogService.listProducts(
            { bestSeller: 'true', limit: 12, prioritizeDepartment: 'true' },
            { compact: true, prioritizeDepartment: true }
          ),
          catalogService.listProducts({ department: 'accessories', limit: 4 }, { compact: true }),
          catalogService.listProducts({ department: 'beauty', limit: 4 }, { compact: true }),
          adminRepository.listBanners({ activeOnly: true, placement: 'hero' }),
        ]);

      return {
        categories,
        jewellery: jewelleryRes.items,
        bestSellers: bestSellersRes.items,
        accessories: accessoriesRes.items,
        beauty: beautyRes.items,
        banners,
      };
    });
    return sendSuccess(res, { data: home });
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
  getHomeShowcase,
  subscribeNewsletter,
};
