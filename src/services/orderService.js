const env = require('../config/env');
const AppError = require('../utils/AppError');
const userRepository = require('../repositories/userRepository');
const orderRepository = require('../repositories/orderRepository');
const cartRepository = require('../repositories/cartRepository');
const paymentService = require('./paymentService');
const emailService = require('../emails/emailService');
const emailTemplates = require('../emails/emailTemplates');
const memoryCache = require('../utils/memoryCache');

async function previewCoupon({ code, userId }) {
  const cart = await cartRepository.getCartDetails(userId);
  const coupon = await orderRepository.findActiveCoupon(code);
  if (!coupon) {
    throw new AppError('Invalid or expired coupon code.', 400, 'INVALID_COUPON');
  }
  const discountAmount = orderRepository.computeCouponDiscount(coupon, cart.summary.subtotal);
  return {
    code: coupon.code,
    description: coupon.description,
    discountAmount,
  };
}

async function placeOrder({ user, addressId, shippingAddress, couponCode, paymentMethod, customerNotes }) {
  paymentService.assertPaymentMethodSupported(paymentMethod);

  let resolvedAddress;
  if (addressId) {
    resolvedAddress = await userRepository.findAddressById(user.id, addressId);
    if (!resolvedAddress) {
      throw new AppError('Selected shipping address was not found.', 404, 'ADDRESS_NOT_FOUND');
    }
  } else if (shippingAddress) {
    resolvedAddress = await userRepository.createAddress(user.id, shippingAddress);
  } else {
    throw new AppError('Please select or provide a shipping address.', 400, 'ADDRESS_REQUIRED');
  }

  const order = await orderRepository.createOrderFromCart({
    userId: user.id,
    shippingAddress: resolvedAddress,
    couponCode: couponCode || null,
    paymentMethod,
    customerNotes,
  });
  memoryCache.invalidateCatalog();

  if (emailService.isEmailConfigured()) {
    const customerMail = emailTemplates.orderConfirmationEmail({
      name: user.full_name,
      orderNumber: order.order_number,
      totalAmount: order.total_amount,
      paymentMethod: order.payment_method,
      items: order.items,
    });
    emailService
      .sendMail({
        to: user.email,
        toName: user.full_name,
        subject: customerMail.subject,
        html: customerMail.html,
        text: customerMail.text,
      })
      .catch(() => {});

    if (env.brevo.senderEmail) {
      const adminMail = emailTemplates.adminNewOrderNotificationEmail({
        orderNumber: order.order_number,
        customerEmail: user.email,
        totalAmount: order.total_amount,
      });
      emailService
        .sendMail({
          to: env.brevo.senderEmail,
          subject: adminMail.subject,
          html: adminMail.html,
          text: adminMail.text,
        })
        .catch(() => {});
    }
  }

  return order;
}

async function cancelCustomerOrder({ orderId, userId, reason }) {
  const existing = await orderRepository.findOrderById(orderId, userId);
  if (!existing) throw new AppError('Order not found.', 404, 'ORDER_NOT_FOUND');
  if (!['pending', 'confirmed'].includes(existing.status)) {
    throw new AppError(
      'Orders already in processing, shipped, or delivered status cannot be cancelled online.',
      400,
      'CANCELLATION_NOT_ALLOWED'
    );
  }
  const updated = await orderRepository.updateOrderStatus({
    orderId,
    status: 'cancelled',
    reason: reason || 'Cancelled by customer',
    actorUserId: userId,
    restoreOnCancel: true,
  });
  memoryCache.invalidateCatalog();
  return updated;
}

async function adminUpdateOrderStatus({ orderId, status, reason, adminUserId }) {
  const existing = await orderRepository.findOrderById(orderId);
  if (!existing) throw new AppError('Order not found.', 404, 'ORDER_NOT_FOUND');

  const updated = await orderRepository.updateOrderStatus({
    orderId,
    status,
    reason,
    actorUserId: adminUserId,
    restoreOnCancel: true,
  });
  memoryCache.invalidateCatalog();

  if (emailService.isEmailConfigured() && existing.customer_email) {
    const mail = emailTemplates.orderStatusUpdateEmail({
      name: existing.customer_name,
      orderNumber: existing.order_number,
      status,
    });
    emailService
      .sendMail({
        to: existing.customer_email,
        toName: existing.customer_name,
        subject: mail.subject,
        html: mail.html,
        text: mail.text,
      })
      .catch(() => {});
  }

  return updated;
}

module.exports = {
  previewCoupon,
  placeOrder,
  cancelCustomerOrder,
  adminUpdateOrderStatus,
};
