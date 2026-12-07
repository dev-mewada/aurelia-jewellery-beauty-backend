const cartRepository = require('../repositories/cartRepository');
const wishlistRepository = require('../repositories/wishlistRepository');
const userRepository = require('../repositories/userRepository');
const orderRepository = require('../repositories/orderRepository');
const productRepository = require('../repositories/productRepository');
const orderService = require('../services/orderService');
const paymentService = require('../services/paymentService');
const AppError = require('../utils/AppError');
const { parsePositiveInt } = require('../utils/params');
const { sendSuccess } = require('../utils/apiResponse');

async function getCart(req, res, next) {
  try {
    const cart = await cartRepository.getCartDetails(req.user.id);
    return sendSuccess(res, { data: cart });
  } catch (err) {
    return next(err);
  }
}

async function addToCart(req, res, next) {
  try {
    const { productId, variantId, quantity } = req.body;
    const product = await productRepository.findById(productId);
    if (!product || !product.is_active) {
      throw new AppError('Product not found.', 404, 'PRODUCT_NOT_FOUND');
    }

    let available = product.stock_quantity;
    if (variantId) {
      const variant = product.variants.find((v) => v.id === variantId && v.is_active);
      if (!variant) throw new AppError('Selected variant not found.', 404, 'VARIANT_NOT_FOUND');
      available = variant.stock_quantity;
    }

    if (available < quantity) {
      throw new AppError(`Only ${available} item(s) available in stock.`, 409, 'OUT_OF_STOCK');
    }

    await cartRepository.addItem(req.user.id, { productId, variantId, quantity });
    const cart = await cartRepository.getCartDetails(req.user.id);
    return sendSuccess(res, { statusCode: 201, message: 'Added to shopping bag.', data: cart });
  } catch (err) {
    return next(err);
  }
}

async function updateCartItem(req, res, next) {
  try {
    const itemId = parsePositiveInt(req.params.itemId, 'cart item id');
    const item = await cartRepository.findCartItem(req.user.id, itemId);
    if (!item) throw new AppError('Cart item not found.', 404, 'CART_ITEM_NOT_FOUND');

    if (req.body.quantity > 0) {
      const product = await productRepository.findById(item.product_id);
      const variant = item.variant_id
        ? product?.variants.find((v) => v.id === item.variant_id)
        : null;
      const stock = variant ? variant.stock_quantity : product?.stock_quantity || 0;
      if (stock < req.body.quantity) {
        throw new AppError(`Only ${stock} item(s) available in stock.`, 409, 'OUT_OF_STOCK');
      }
    }

    await cartRepository.updateItemQuantity(req.user.id, itemId, req.body.quantity);
    const cart = await cartRepository.getCartDetails(req.user.id);
    return sendSuccess(res, { message: 'Shopping bag updated.', data: cart });
  } catch (err) {
    return next(err);
  }
}

async function removeCartItem(req, res, next) {
  try {
    const itemId = parsePositiveInt(req.params.itemId, 'cart item id');
    await cartRepository.removeItem(req.user.id, itemId);
    const cart = await cartRepository.getCartDetails(req.user.id);
    return sendSuccess(res, { message: 'Item removed from shopping bag.', data: cart });
  } catch (err) {
    return next(err);
  }
}

async function getWishlist(req, res, next) {
  try {
    const items = await wishlistRepository.listWishlist(req.user.id);
    return sendSuccess(res, { data: { items, count: items.length } });
  } catch (err) {
    return next(err);
  }
}

async function addWishlistItem(req, res, next) {
  try {
    const productId = parsePositiveInt(req.params.productId, 'product id');
    const product = await productRepository.findById(productId);
    if (!product || !product.is_active) {
      throw new AppError('Product not found.', 404, 'PRODUCT_NOT_FOUND');
    }
    await wishlistRepository.addProduct(req.user.id, productId);
    const items = await wishlistRepository.listWishlist(req.user.id);
    return sendSuccess(res, { statusCode: 201, message: 'Saved to wishlist.', data: { items, count: items.length } });
  } catch (err) {
    return next(err);
  }
}

async function removeWishlistItem(req, res, next) {
  try {
    const productId = parsePositiveInt(req.params.productId, 'product id');
    await wishlistRepository.removeProduct(req.user.id, productId);
    const items = await wishlistRepository.listWishlist(req.user.id);
    return sendSuccess(res, { message: 'Removed from wishlist.', data: { items, count: items.length } });
  } catch (err) {
    return next(err);
  }
}

async function listAddresses(req, res, next) {
  try {
    const addresses = await userRepository.listAddresses(req.user.id);
    return sendSuccess(res, { data: { addresses } });
  } catch (err) {
    return next(err);
  }
}

async function createAddress(req, res, next) {
  try {
    const address = await userRepository.createAddress(req.user.id, req.body);
    return sendSuccess(res, { statusCode: 201, message: 'Address saved.', data: { address } });
  } catch (err) {
    return next(err);
  }
}

async function updateAddress(req, res, next) {
  try {
    const addressId = parsePositiveInt(req.params.id, 'address id');
    const address = await userRepository.updateAddress(req.user.id, addressId, req.body);
    if (!address) throw new AppError('Address not found.', 404, 'ADDRESS_NOT_FOUND');
    return sendSuccess(res, { message: 'Address updated.', data: { address } });
  } catch (err) {
    return next(err);
  }
}

async function deleteAddress(req, res, next) {
  try {
    const addressId = parsePositiveInt(req.params.id, 'address id');
    const ok = await userRepository.deleteAddress(req.user.id, addressId);
    if (!ok) throw new AppError('Address not found.', 404, 'ADDRESS_NOT_FOUND');
    return sendSuccess(res, { message: 'Address deleted.' });
  } catch (err) {
    return next(err);
  }
}

async function validateCoupon(req, res, next) {
  try {
    const preview = await orderService.previewCoupon({ code: req.body.code, userId: req.user.id });
    return sendSuccess(res, { message: 'Coupon applied.', data: preview });
  } catch (err) {
    return next(err);
  }
}

async function getPaymentMethods(_req, res) {
  return sendSuccess(res, { data: { methods: paymentService.getSupportedMethods() } });
}

async function checkout(req, res, next) {
  try {
    const order = await orderService.placeOrder({
      user: req.user,
      ...req.body,
    });
    return sendSuccess(res, {
      statusCode: 201,
      message: 'Order placed successfully.',
      data: { order },
    });
  } catch (err) {
    return next(err);
  }
}

async function listMyOrders(req, res, next) {
  try {
    const orders = await orderRepository.listOrdersByUser(req.user.id);
    return sendSuccess(res, { data: { orders } });
  } catch (err) {
    return next(err);
  }
}

async function getOrderById(req, res, next) {
  try {
    const orderId = parsePositiveInt(req.params.id, 'order id');
    const order = await orderRepository.findOrderById(orderId, req.user.id);
    if (!order) throw new AppError('Order not found.', 404, 'ORDER_NOT_FOUND');
    return sendSuccess(res, { data: { order } });
  } catch (err) {
    return next(err);
  }
}

async function cancelMyOrder(req, res, next) {
  try {
    const orderId = parsePositiveInt(req.params.id, 'order id');
    const order = await orderService.cancelCustomerOrder({
      orderId,
      userId: req.user.id,
      reason: req.body?.reason,
    });
    return sendSuccess(res, { message: 'Order cancelled.', data: { order } });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  getCart,
  addToCart,
  updateCartItem,
  removeCartItem,
  getWishlist,
  addWishlistItem,
  removeWishlistItem,
  listAddresses,
  createAddress,
  updateAddress,
  deleteAddress,
  validateCoupon,
  getPaymentMethods,
  checkout,
  listMyOrders,
  getOrderById,
  cancelMyOrder,
};
