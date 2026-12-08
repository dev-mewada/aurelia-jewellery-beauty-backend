const env = require('../config/env');
const brand = require('../config/brand');
const catalogService = require('../services/catalogService');
const orderService = require('../services/orderService');
const adminRepository = require('../repositories/adminRepository');
const emailService = require('../emails/emailService');
const aiProvider = require('../ai/aiProvider');
const AppError = require('../utils/AppError');
const { parsePositiveInt } = require('../utils/params');
const { sendSuccess } = require('../utils/apiResponse');
const memoryCache = require('../utils/memoryCache');

async function getDashboard(req, res, next) {
  try {
    const stats = await adminRepository.getDashboardStats({
      startDate: req.query.startDate || null,
      endDate: req.query.endDate || null,
    });
    return sendSuccess(res, { data: stats });
  } catch (err) {
    return next(err);
  }
}

async function listProducts(req, res, next) {
  try {
    const result = await catalogService.listProducts(req.query, { includeInactive: true });
    return sendSuccess(res, {
      data: { products: result.items },
      meta: { pagination: result.pagination },
    });
  } catch (err) {
    return next(err);
  }
}

async function getProductById(req, res, next) {
  try {
    const id = parsePositiveInt(req.params.id, 'product id');
    const product = await catalogService.getProductById(id);
    return sendSuccess(res, { data: { product } });
  } catch (err) {
    return next(err);
  }
}

async function createProduct(req, res, next) {
  try {
    const product = await catalogService.createProduct(req.body, req.user.id);
    await adminRepository.logAdminActivity({
      adminUserId: req.user.id,
      action: 'CREATE_PRODUCT',
      entityType: 'product',
      entityId: product.id,
      details: { sku: product.sku, name: product.name },
      ipAddress: req.ip,
    });
    return sendSuccess(res, {
      statusCode: 201,
      message: 'Product created successfully.',
      data: { product },
    });
  } catch (err) {
    return next(err);
  }
}

async function updateProduct(req, res, next) {
  try {
    const id = parsePositiveInt(req.params.id, 'product id');
    const product = await catalogService.updateProduct(id, req.body);
    await adminRepository.logAdminActivity({
      adminUserId: req.user.id,
      action: 'UPDATE_PRODUCT',
      entityType: 'product',
      entityId: product.id,
      ipAddress: req.ip,
    });
    return sendSuccess(res, {
      message: 'Product updated successfully.',
      data: { product },
    });
  } catch (err) {
    return next(err);
  }
}

async function deleteProduct(req, res, next) {
  try {
    const id = parsePositiveInt(req.params.id, 'product id');
    await catalogService.deleteProduct(id);
    await adminRepository.logAdminActivity({
      adminUserId: req.user.id,
      action: 'DEACTIVATE_PRODUCT',
      entityType: 'product',
      entityId: id,
      ipAddress: req.ip,
    });
    return sendSuccess(res, { message: 'Product deactivated successfully.' });
  } catch (err) {
    return next(err);
  }
}

async function listCategories(_req, res, next) {
  try {
    const categories = await catalogService.listCategories({ includeInactive: true });
    return sendSuccess(res, { data: { categories } });
  } catch (err) {
    return next(err);
  }
}

async function createCategory(req, res, next) {
  try {
    const category = await catalogService.createCategory(req.body);
    return sendSuccess(res, {
      statusCode: 201,
      message: 'Category created.',
      data: { category },
    });
  } catch (err) {
    return next(err);
  }
}

async function updateCategory(req, res, next) {
  try {
    const id = parsePositiveInt(req.params.id, 'category id');
    const category = await catalogService.updateCategory(id, req.body);
    return sendSuccess(res, { message: 'Category updated.', data: { category } });
  } catch (err) {
    return next(err);
  }
}

async function deleteCategory(req, res, next) {
  try {
    const id = parsePositiveInt(req.params.id, 'category id');
    await catalogService.deleteCategory(id);
    return sendSuccess(res, { message: 'Category deleted.' });
  } catch (err) {
    return next(err);
  }
}

async function adjustInventory(req, res, next) {
  try {
    await adminRepository.adjustInventory({
      ...req.body,
      adminUserId: req.user.id,
    });
    memoryCache.invalidateCatalog();
    await adminRepository.logAdminActivity({
      adminUserId: req.user.id,
      action: 'ADJUST_INVENTORY',
      entityType: 'product',
      entityId: req.body.productId,
      details: req.body,
      ipAddress: req.ip,
    });
    return sendSuccess(res, { message: 'Inventory updated successfully.' });
  } catch (err) {
    return next(err);
  }
}

async function listOrders(req, res, next) {
  try {
    const result = await adminRepository.listAllOrders(req.query);
    return sendSuccess(res, {
      data: { orders: result.items },
      meta: { pagination: result.pagination },
    });
  } catch (err) {
    return next(err);
  }
}

async function updateOrderStatus(req, res, next) {
  try {
    const orderId = parsePositiveInt(req.params.id, 'order id');
    const order = await orderService.adminUpdateOrderStatus({
      orderId,
      status: req.body.status,
      reason: req.body.reason,
      adminUserId: req.user.id,
    });
    await adminRepository.logAdminActivity({
      adminUserId: req.user.id,
      action: 'UPDATE_ORDER_STATUS',
      entityType: 'order',
      entityId: order.id,
      details: { status: req.body.status },
      ipAddress: req.ip,
    });
    return sendSuccess(res, { message: 'Order status updated.', data: { order } });
  } catch (err) {
    return next(err);
  }
}

async function listCustomers(req, res, next) {
  try {
    const result = await adminRepository.listCustomers(req.query);
    return sendSuccess(res, {
      data: { customers: result.items },
      meta: { pagination: result.pagination },
    });
  } catch (err) {
    return next(err);
  }
}

async function listCoupons(_req, res, next) {
  try {
    const coupons = await adminRepository.listCoupons();
    return sendSuccess(res, { data: { coupons } });
  } catch (err) {
    return next(err);
  }
}

async function createCoupon(req, res, next) {
  try {
    const coupon = await adminRepository.createCoupon(req.body);
    return sendSuccess(res, { statusCode: 201, message: 'Coupon created.', data: { coupon } });
  } catch (err) {
    return next(err);
  }
}

async function toggleCoupon(req, res, next) {
  try {
    const id = parsePositiveInt(req.params.id, 'coupon id');
    await adminRepository.toggleCoupon(id, Boolean(req.body.isActive));
    return sendSuccess(res, { message: 'Coupon status updated.' });
  } catch (err) {
    return next(err);
  }
}

async function deleteCoupon(req, res, next) {
  try {
    const id = parsePositiveInt(req.params.id, 'coupon id');
    await adminRepository.deleteCoupon(id);
    return sendSuccess(res, { message: 'Coupon deleted.' });
  } catch (err) {
    return next(err);
  }
}

async function listBanners(_req, res, next) {
  try {
    const banners = await adminRepository.listBanners();
    return sendSuccess(res, { data: { banners } });
  } catch (err) {
    return next(err);
  }
}

async function createBanner(req, res, next) {
  try {
    const banner = await adminRepository.createBanner(req.body);
    memoryCache.invalidateCatalog();
    return sendSuccess(res, { statusCode: 201, message: 'Banner created.', data: { banner } });
  } catch (err) {
    return next(err);
  }
}

async function deleteBanner(req, res, next) {
  try {
    const id = parsePositiveInt(req.params.id, 'banner id');
    await adminRepository.deleteBanner(id);
    memoryCache.invalidateCatalog();
    return sendSuccess(res, { message: 'Banner deleted.' });
  } catch (err) {
    return next(err);
  }
}

async function listReviews(_req, res, next) {
  try {
    const reviews = await adminRepository.listAllReviews();
    return sendSuccess(res, { data: { reviews } });
  } catch (err) {
    return next(err);
  }
}

async function moderateReview(req, res, next) {
  try {
    const id = parsePositiveInt(req.params.id, 'review id');
    const ok = await adminRepository.moderateReview(id, req.body.status);
    if (!ok) throw new AppError('Review not found.', 404, 'REVIEW_NOT_FOUND');
    memoryCache.invalidateCatalog();
    return sendSuccess(res, { message: 'Review status updated.' });
  } catch (err) {
    return next(err);
  }
}

async function getSystemSettings(_req, res) {
  return sendSuccess(res, {
    data: {
      brand: { name: brand.name, tagline: brand.tagline, supportEmail: brand.supportEmail },
      database: {
        databaseName: env.db.database,
        sslEnabled: env.db.ssl,
        configured: env.validateDatabaseConfig(env).valid,
      },
      email: {
        provider: 'Brevo REST API v3',
        configured: emailService.isEmailConfigured(),
        senderEmail: env.brevo.senderEmail || null,
        senderName: env.brevo.senderName,
      },
      ai: aiProvider.getAiStatus(),
      payment: {
        defaultMethod: env.payment.defaultMethod,
        razorpayConfigured: Boolean(env.payment.razorpayKeyId && env.payment.razorpayKeySecret),
      },
    },
  });
}

module.exports = {
  getDashboard,
  listProducts,
  getProductById,
  createProduct,
  updateProduct,
  deleteProduct,
  listCategories,
  createCategory,
  updateCategory,
  deleteCategory,
  adjustInventory,
  listOrders,
  updateOrderStatus,
  listCustomers,
  listCoupons,
  createCoupon,
  toggleCoupon,
  deleteCoupon,
  listBanners,
  createBanner,
  deleteBanner,
  listReviews,
  moderateReview,
  getSystemSettings,
};
