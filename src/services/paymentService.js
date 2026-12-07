const env = require('../config/env');
const AppError = require('../utils/AppError');

function getSupportedMethods() {
  const razorpayReady = Boolean(env.payment.razorpayKeyId && env.payment.razorpayKeySecret);
  return [
    {
      code: 'COD',
      label: 'Cash on Delivery',
      enabled: true,
      description: 'Pay upon delivery to your doorstep.',
    },
    {
      code: 'RAZORPAY',
      label: 'Razorpay (Cards, UPI, NetBanking)',
      enabled: razorpayReady,
      description: razorpayReady
        ? 'Online instant payment via Razorpay.'
        : 'Online payment gateway is not configured yet. Please select Cash on Delivery.',
    },
  ];
}

function assertPaymentMethodSupported(method) {
  if (method === 'COD') return true;
  if (method === 'RAZORPAY') {
    if (!env.payment.razorpayKeyId || !env.payment.razorpayKeySecret) {
      throw new AppError(
        'Razorpay payment gateway is not configured on this environment. Please use Cash on Delivery.',
        503,
        'PAYMENT_PROVIDER_UNCONFIGURED'
      );
    }
    throw new AppError(
      'Online Razorpay checkout verification is scheduled for Phase 2 payment gateway activation.',
      501,
      'PAYMENT_NOT_ACTIVE'
    );
  }
  throw new AppError('Unsupported payment method.', 400, 'INVALID_PAYMENT_METHOD');
}

module.exports = {
  getSupportedMethods,
  assertPaymentMethodSupported,
};
