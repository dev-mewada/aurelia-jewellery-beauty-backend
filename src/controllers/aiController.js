const aiProvider = require('../ai/aiProvider');
const aiService = require('../ai/aiService');
const aiRepository = require('../repositories/aiRepository');
const { sendSuccess } = require('../utils/apiResponse');
const memoryCache = require('../utils/memoryCache');

async function getAiStatus(_req, res) {
  return sendSuccess(res, { data: aiProvider.getAiStatus() });
}

async function assistantChat(req, res, next) {
  try {
    const result = await aiService.chatWithAssistant({
      user: req.user || null,
      sessionKey: req.body.sessionKey,
      message: req.body.message,
    });
    return sendSuccess(res, { data: result });
  } catch (err) {
    return next(err);
  }
}

async function getAssistantHistory(req, res, next) {
  try {
    const messages = await aiRepository.listConversationMessages(req.user.id, 'assistant');
    return sendSuccess(res, { data: { messages } });
  } catch (err) {
    return next(err);
  }
}

async function getRecommendations(req, res, next) {
  try {
    const recentIds = String(req.query.recentIds || '')
      .split(',')
      .map((s) => Number(s.trim()))
      .filter(Boolean);
    const productId = req.query.productId || null;

    if (req.user) {
      res.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');
      const result = await aiService.getSmartRecommendations({
        user: req.user,
        productId,
        recentIds,
      });
      return sendSuccess(res, { data: result });
    }

    res.set('Cache-Control', 'public, max-age=60, stale-while-revalidate=120');
    res.set('Vary', 'Cookie, Authorization');
    const key = memoryCache.buildKey('recommendations', {
      productId: productId || 'none',
      recentIds: recentIds.join(','),
    });
    const result = await memoryCache.getOrSet(key, 60_000, () =>
      aiService.getSmartRecommendations({
        user: null,
        productId,
        recentIds,
      })
    );
    return sendSuccess(res, { data: result });
  } catch (err) {
    return next(err);
  }
}

async function visualSearch(req, res, next) {
  try {
    const result = await aiService.visualSearch({ file: req.file });
    return sendSuccess(res, { data: result });
  } catch (err) {
    return next(err);
  }
}

async function beautyFinder(req, res, next) {
  try {
    const result = await aiService.runBeautyFinder(req.body);
    return sendSuccess(res, { data: result });
  } catch (err) {
    return next(err);
  }
}

async function adminInsights(_req, res, next) {
  try {
    const result = await aiService.generateAdminInsights();
    return sendSuccess(res, { data: result });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  getAiStatus,
  assistantChat,
  getAssistantHistory,
  getRecommendations,
  visualSearch,
  beautyFinder,
  adminInsights,
};
