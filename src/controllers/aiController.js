const aiProvider = require('../ai/aiProvider');
const aiService = require('../ai/aiService');
const aiRepository = require('../repositories/aiRepository');
const { sendSuccess } = require('../utils/apiResponse');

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
    const result = await aiService.getSmartRecommendations({
      user: req.user || null,
      productId: req.query.productId || null,
      recentIds,
    });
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
