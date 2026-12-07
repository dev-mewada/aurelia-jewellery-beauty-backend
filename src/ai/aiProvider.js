const env = require('../config/env');
const AppError = require('../utils/AppError');

function getAiStatus() {
  return env.validateAiConfig(env);
}

async function fetchWithTimeout(url, options, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function generateText({ systemInstruction, userPrompt, image = null }) {
  const status = getAiStatus();
  if (!status.configured) {
    throw new AppError(
      'AI assistant is currently unavailable because no AI provider key is configured on the server.',
      503,
      'AI_UNAVAILABLE'
    );
  }

  const maxTokens = env.ai.maxTokens || 700;
  const timeoutMs = env.ai.timeoutMs || 15000;

  if (status.provider === 'gemini') {
    const model = image ? env.ai.visionModel : env.ai.textModel;
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(env.ai.apiKey)}`;
    const parts = [{ text: userPrompt }];
    if (image) {
      parts.push({
        inline_data: {
          mime_type: image.mimeType,
          data: image.base64,
        },
      });
    }

    const res = await fetchWithTimeout(
      url,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemInstruction }] },
          contents: [{ role: 'user', parts }],
          generationConfig: {
            maxOutputTokens: maxTokens,
            temperature: 0.3,
          },
        }),
      },
      timeoutMs
    );

    const payload = await res.json().catch(() => null);
    if (!res.ok) {
      throw new AppError(
        'AI provider returned an error while processing your request.',
        502,
        'AI_PROVIDER_ERROR'
      );
    }

    const text =
      payload?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
    const tokenUsage = payload?.usageMetadata?.totalTokenCount || null;
    return { text: text.trim(), provider: 'gemini', tokenUsage };
  }

  if (status.provider === 'openai') {
    const model = image ? env.ai.visionModel : env.ai.textModel;
    const userContent = image
      ? [
          { type: 'text', text: userPrompt },
          {
            type: 'image_url',
            image_url: { url: `data:${image.mimeType};base64,${image.base64}` },
          },
        ]
      : userPrompt;

    const res = await fetchWithTimeout(
      'https://api.openai.com/v1/chat/completions',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${env.ai.apiKey}`,
        },
        body: JSON.stringify({
          model,
          max_tokens: maxTokens,
          temperature: 0.3,
          messages: [
            { role: 'system', content: systemInstruction },
            { role: 'user', content: userContent },
          ],
        }),
      },
      timeoutMs
    );

    const payload = await res.json().catch(() => null);
    if (!res.ok) {
      throw new AppError(
        'AI provider returned an error while processing your request.',
        502,
        'AI_PROVIDER_ERROR'
      );
    }

    const text = payload?.choices?.[0]?.message?.content || '';
    const tokenUsage = payload?.usage?.total_tokens || null;
    return { text: String(text).trim(), provider: 'openai', tokenUsage };
  }

  throw new AppError('Configured AI provider is not supported.', 503, 'AI_UNAVAILABLE');
}

module.exports = {
  getAiStatus,
  generateText,
};
