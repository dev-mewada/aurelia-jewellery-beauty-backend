const voiceAssistantService = require('../ai/voiceAssistantService');
const voiceActionService = require('../ai/voiceActionService');
const { sendSuccess } = require('../utils/apiResponse');

async function getStatus(_req, res, next) {
  try {
    return sendSuccess(res, { data: voiceAssistantService.getAssistantStatus() });
  } catch (err) {
    return next(err);
  }
}

async function postMessage(req, res, next) {
  try {
    const data = await voiceAssistantService.handleVoiceMessage({
      user: req.user || null,
      body: req.body,
    });
    return sendSuccess(res, { data });
  } catch (err) {
    return next(err);
  }
}

async function postAction(req, res, next) {
  try {
    const data = await voiceActionService.executeConfirmedVoiceAction({
      user: req.user,
      payload: req.body,
    });
    return sendSuccess(res, { data });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  getStatus,
  postMessage,
  postAction,
};
