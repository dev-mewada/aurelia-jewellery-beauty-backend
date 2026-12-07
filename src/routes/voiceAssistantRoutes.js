const express = require('express');
const voiceAssistantController = require('../controllers/voiceAssistantController');
const { authenticate, optionalAuth } = require('../middleware/authMiddleware');
const { voiceLimiter } = require('../middleware/rateLimitMiddleware');
const validate = require('../middleware/validateMiddleware');
const { voiceMessageSchema, voiceActionSchema } = require('../validators/voiceAssistantValidator');

const router = express.Router();

router.get('/status', voiceAssistantController.getStatus);
router.post('/message', voiceLimiter, optionalAuth, validate(voiceMessageSchema), voiceAssistantController.postMessage);
router.post('/action', voiceLimiter, authenticate, validate(voiceActionSchema), voiceAssistantController.postAction);

module.exports = router;
