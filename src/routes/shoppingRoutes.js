const express = require('express');
const shoppingController = require('../controllers/shoppingController');
const { authenticate } = require('../middleware/authMiddleware');
const validate = require('../middleware/validateMiddleware');
const {
  cartAddSchema,
  cartUpdateSchema,
  addressSchema,
  couponValidateSchema,
  checkoutSchema,
} = require('../validators/shoppingValidator');

const router = express.Router();

// Cart
router.get('/cart', authenticate, shoppingController.getCart);
router.post('/cart/items', authenticate, validate(cartAddSchema), shoppingController.addToCart);
router.patch('/cart/items/:itemId', authenticate, validate(cartUpdateSchema), shoppingController.updateCartItem);
router.delete('/cart/items/:itemId', authenticate, shoppingController.removeCartItem);

// Wishlist
router.get('/wishlist', authenticate, shoppingController.getWishlist);
router.post('/wishlist/:productId', authenticate, shoppingController.addWishlistItem);
router.delete('/wishlist/:productId', authenticate, shoppingController.removeWishlistItem);

// Addresses
router.get('/addresses', authenticate, shoppingController.listAddresses);
router.post('/addresses', authenticate, validate(addressSchema), shoppingController.createAddress);
router.put('/addresses/:id', authenticate, validate(addressSchema), shoppingController.updateAddress);
router.delete('/addresses/:id', authenticate, shoppingController.deleteAddress);

// Coupons, Payments & Orders
router.post('/coupons/validate', authenticate, validate(couponValidateSchema), shoppingController.validateCoupon);
router.get('/payments/methods', authenticate, shoppingController.getPaymentMethods);
router.post('/orders/checkout', authenticate, validate(checkoutSchema), shoppingController.checkout);
router.get('/orders', authenticate, shoppingController.listMyOrders);
router.get('/orders/:id', authenticate, shoppingController.getOrderById);
router.post('/orders/:id/cancel', authenticate, shoppingController.cancelMyOrder);

module.exports = router;
