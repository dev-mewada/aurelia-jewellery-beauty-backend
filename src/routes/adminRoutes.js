const express = require('express');
const adminController = require('../controllers/adminController');
const aiController = require('../controllers/aiController');
const { authenticate, requireRole } = require('../middleware/authMiddleware');
const validate = require('../middleware/validateMiddleware');
const {
  productQuerySchema,
  createProductSchema,
  updateProductSchema,
  createCategorySchema,
  updateCategorySchema,
} = require('../validators/catalogValidator');
const { orderStatusSchema } = require('../validators/shoppingValidator');
const {
  couponSchema,
  bannerSchema,
  inventoryAdjustSchema,
  reviewModerationSchema,
} = require('../validators/adminValidator');

const router = express.Router();

router.use(authenticate, requireRole('admin'));

router.get('/dashboard', adminController.getDashboard);
router.get('/settings', adminController.getSystemSettings);
router.get('/ai/insights', aiController.adminInsights);

// Products & Inventory
router.get('/products', validate(productQuerySchema, 'query'), adminController.listProducts);
router.get('/products/:id', adminController.getProductById);
router.post('/products', validate(createProductSchema), adminController.createProduct);
router.put('/products/:id', validate(updateProductSchema), adminController.updateProduct);
router.delete('/products/:id', adminController.deleteProduct);
router.post('/inventory/adjust', validate(inventoryAdjustSchema), adminController.adjustInventory);

// Categories
router.get('/categories', adminController.listCategories);
router.post('/categories', validate(createCategorySchema), adminController.createCategory);
router.put('/categories/:id', validate(updateCategorySchema), adminController.updateCategory);
router.delete('/categories/:id', adminController.deleteCategory);

// Orders
router.get('/orders', adminController.listOrders);
router.patch('/orders/:id/status', validate(orderStatusSchema), adminController.updateOrderStatus);

// Customers
router.get('/customers', adminController.listCustomers);

// Coupons
router.get('/coupons', adminController.listCoupons);
router.post('/coupons', validate(couponSchema), adminController.createCoupon);
router.patch('/coupons/:id', adminController.toggleCoupon);
router.delete('/coupons/:id', adminController.deleteCoupon);

// Banners
router.get('/banners', adminController.listBanners);
router.post('/banners', validate(bannerSchema), adminController.createBanner);
router.delete('/banners/:id', adminController.deleteBanner);

// Reviews
router.get('/reviews', adminController.listReviews);
router.patch('/reviews/:id', validate(reviewModerationSchema), adminController.moderateReview);

module.exports = router;
