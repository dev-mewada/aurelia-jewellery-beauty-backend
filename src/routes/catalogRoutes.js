const express = require('express');
const catalogController = require('../controllers/catalogController');
const { authenticate } = require('../middleware/authMiddleware');
const validate = require('../middleware/validateMiddleware');
const { productQuerySchema, reviewSchema } = require('../validators/catalogValidator');
const { newsletterSchema } = require('../validators/aiValidator');

const router = express.Router();

router.get('/categories', catalogController.getCategories);
router.get('/products', validate(productQuerySchema, 'query'), catalogController.getProducts);
router.get('/products/suggestions', catalogController.getSearchSuggestions);
router.get('/products/:slug', catalogController.getProductBySlug);
router.post('/products/:id/reviews', authenticate, validate(reviewSchema), catalogController.createReview);
router.get('/banners', catalogController.getActiveBanners);
router.post('/newsletter', validate(newsletterSchema), catalogController.subscribeNewsletter);

module.exports = router;
