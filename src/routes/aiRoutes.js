const express = require('express');
const aiController = require('../controllers/aiController');
const { authenticate, optionalAuth } = require('../middleware/authMiddleware');
const { aiLimiter } = require('../middleware/rateLimitMiddleware');
const { uploadSingleImage, verifyImageMagicBytes } = require('../middleware/uploadMiddleware');
const validate = require('../middleware/validateMiddleware');
const { assistantMessageSchema, beautyFinderSchema } = require('../validators/aiValidator');

const router = express.Router();

router.get('/status', aiController.getAiStatus);
router.get('/recommendations', optionalAuth, aiController.getRecommendations);
router.post('/assistant/chat', aiLimiter, optionalAuth, validate(assistantMessageSchema), aiController.assistantChat);
router.get('/assistant/history', authenticate, aiController.getAssistantHistory);
router.post('/beauty-finder', aiLimiter, optionalAuth, validate(beautyFinderSchema), aiController.beautyFinder);
router.post(
  '/visual-search',
  aiLimiter,
  optionalAuth,
  uploadSingleImage,
  verifyImageMagicBytes,
  aiController.visualSearch
);

module.exports = router;
