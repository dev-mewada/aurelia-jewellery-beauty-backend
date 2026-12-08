const express = require('express');
const catalogController = require('../controllers/catalogController');
const { authenticate } = require('../middleware/authMiddleware');
const { cachePublic, noStorePrivate } = require('../middleware/cacheMiddleware');
const validate = require('../middleware/validateMiddleware');
const { productQuerySchema, reviewSchema } = require('../validators/catalogValidator');
const { newsletterSchema } = require('../validators/aiValidator');

const router = express.Router();

router.get('/home', cachePublic(60, 120), catalogController.getHomeShowcase);
router.get('/categories', cachePublic(120, 300), catalogController.getCategories);
router.get('/products', cachePublic(45, 120), validate(productQuerySchema, 'query'), catalogController.getProducts);
router.get('/products/suggestions', cachePublic(45, 120), catalogController.getSearchSuggestions);
router.get('/products/:slug', cachePublic(60, 120), catalogController.getProductBySlug);
router.post('/products/:id/reviews', noStorePrivate, authenticate, validate(reviewSchema), catalogController.createReview);
router.get('/banners', cachePublic(120, 300), catalogController.getActiveBanners);
router.post('/newsletter', noStorePrivate, validate(newsletterSchema), catalogController.subscribeNewsletter);

module.exports = router;
