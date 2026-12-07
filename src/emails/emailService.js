const env = require('../config/env');
const AppError = require('../utils/AppError');

function isEmailConfigured(config = env) {
  return env.validateBrevoConfig(config).valid;
}

function assertBrevoConfigured(config = env) {
  const check = env.validateBrevoConfig(config);
  if (!check.valid) {
    throw new AppError(
      'Transactional email service is unavailable. Please configure Brevo API settings on the backend.',
      503,
      'EMAIL_SERVICE_UNAVAILABLE'
    );
  }
}

async function brevoRequest(endpointPath, { method = 'GET', body = null, config = env } = {}) {
  assertBrevoConfigured(config);

  const url = `${config.brevo.apiBaseUrl}${endpointPath}`;
  const controller = new AbortController();
  const timeoutMs = config.brevo.timeoutMs || 10000;
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      method,
      headers: {
        'api-key': config.brevo.apiKey,
        'content-type': 'application/json',
        accept: 'application/json',
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });

    let data = null;
    try {
      const rawText = await response.text();
      data = rawText ? JSON.parse(rawText) : null;
    } catch {
      data = null;
    }

    if (!response.ok) {
      if (response.status === 401) {
        throw new AppError(
          'Brevo API authentication failed (401 Unauthorized). Check BREVO_API_KEY in backend/.env.',
          503,
          'BREVO_AUTH_FAILED'
        );
      }
      if (response.status === 403) {
        throw new AppError(
          'Brevo API access denied (403 Forbidden). Verify API key permissions and IP allowlist.',
          503,
          'BREVO_FORBIDDEN'
        );
      }
      if (response.status === 429) {
        throw new AppError(
          'Email provider rate limit exceeded. Please try again shortly.',
          429,
          'EMAIL_RATE_LIMITED'
        );
      }
      const providerCode = data?.code ? ` (${data.code})` : '';
      throw new AppError(
        `Unable to process transactional email via Brevo${providerCode}.`,
        503,
        'EMAIL_DELIVERY_FAILED'
      );
    }

    return data;
  } catch (err) {
    if (err instanceof AppError) throw err;
    if (err && err.name === 'AbortError') {
      throw new AppError(
        'Transactional email request timed out while contacting Brevo.',
        504,
        'EMAIL_TIMEOUT'
      );
    }
    throw new AppError(
      'Unable to reach Brevo transactional email service.',
      503,
      'EMAIL_DELIVERY_FAILED'
    );
  } finally {
    clearTimeout(timer);
  }
}

async function verifyBrevoAccount(config = env) {
  const account = await brevoRequest('/account', { method: 'GET', config });
  return {
    authenticated: true,
    email: account?.email || config.brevo.senderEmail,
    plan: Array.isArray(account?.plan) ? account.plan.map((p) => p.type).join(', ') : 'configured',
  };
}

async function sendMail({ to, toName = '', subject, html, text }, config = env) {
  assertBrevoConfigured(config);

  const payload = {
    sender: {
      name: config.brevo.senderName,
      email: config.brevo.senderEmail,
    },
    to: [
      {
        email: String(to).trim(),
        ...(toName ? { name: String(toName).trim() } : {}),
      },
    ],
    subject,
    htmlContent: html,
    ...(text ? { textContent: text } : {}),
  };

  const data = await brevoRequest('/smtp/email', {
    method: 'POST',
    body: payload,
    config,
  });

  return {
    messageId: data?.messageId || null,
  };
}

module.exports = {
  isEmailConfigured,
  verifyBrevoAccount,
  sendMail,
};
