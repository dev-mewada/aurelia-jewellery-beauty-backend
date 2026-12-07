const AppError = require('../utils/AppError');
const productRepository = require('../repositories/productRepository');
const cartRepository = require('../repositories/cartRepository');

const ALLOWED_ACTIONS = new Set(['add_to_cart', 'remove_from_cart', 'update_cart_qty']);
const IDEMPOTENCY_TTL_MS = 30 * 1000;
const recentRequests = new Map();

function getCachedActionResult(userId, requestId) {
  if (!requestId) return null;
  const key = `${userId}:${requestId}`;
  const hit = recentRequests.get(key);
  if (!hit) return null;
  if (Date.now() - hit.timestamp > IDEMPOTENCY_TTL_MS) {
    recentRequests.delete(key);
    return null;
  }
  return hit.result;
}

function storeActionResult(userId, requestId, result) {
  if (!requestId) return;
  if (recentRequests.size > 500) {
    const now = Date.now();
    for (const [k, v] of recentRequests.entries()) {
      if (now - v.timestamp > IDEMPOTENCY_TTL_MS) recentRequests.delete(k);
    }
  }
  recentRequests.set(`${userId}:${requestId}`, { timestamp: Date.now(), result });
}

function formatActionReply(language, key, vars = {}) {
  const name = vars.name || 'item';
  const qty = vars.qty ?? 1;
  const templates = {
    added: {
      en: `Added ${qty} × ${name} to your shopping bag.`,
      hi: `${name} (${qty}) आपके शॉपिंग बैग में जोड़ दिया गया है।`,
      hinglish: `${qty} × ${name} aapke shopping bag mein add kar diya gaya hai.`,
    },
    updated: {
      en: `Updated ${name} quantity to ${qty} in your bag.`,
      hi: `${name} की मात्रा ${qty} अपडेट कर दी गई है।`,
      hinglish: `${name} ki quantity ${qty} update kar di gayi hai.`,
    },
    removed: {
      en: `Removed ${name} from your shopping bag.`,
      hi: `${name} को आपके शॉपिंग बैग से हटा दिया गया है।`,
      hinglish: `${name} ko aapke shopping bag se hata diya gaya hai.`,
    },
  };
  const bucket = templates[key] || templates.added;
  return bucket[language] || bucket.en;
}

async function executeConfirmedVoiceAction({ user, payload }) {
  if (!user || !user.id) {
    throw new AppError('Please sign in to modify your shopping bag.', 401, 'AUTH_REQUIRED');
  }

  const { action, language = 'en', productId, variantId = null, itemId, quantity = 1, confirmed, requestId } = payload;

  if (!ALLOWED_ACTIONS.has(action)) {
    throw new AppError('Requested voice action is not permitted.', 400, 'INVALID_VOICE_ACTION');
  }

  if (confirmed !== true) {
    throw new AppError('Explicit confirmation is required before modifying your bag.', 400, 'CONFIRMATION_REQUIRED');
  }

  const cached = getCachedActionResult(user.id, requestId);
  if (cached) {
    return { ...cached, deduplicated: true };
  }

  let outcomeMessage = '';

  if (action === 'add_to_cart') {
    if (!productId) {
      throw new AppError('Product selection is required to add to bag.', 400, 'PRODUCT_ID_REQUIRED');
    }
    const product = await productRepository.findById(productId);
    if (!product || !product.is_active) {
      throw new AppError('Selected product is currently unavailable.', 404, 'PRODUCT_NOT_FOUND');
    }

    let availableStock = Number(product.stock_quantity || 0);
    let resolvedVariantId = variantId ?? null;
    if (resolvedVariantId !== null) {
      const matchedVariant = (product.variants || []).find(
        (v) => Number(v.id) === Number(resolvedVariantId) && v.is_active
      );
      if (!matchedVariant) {
        throw new AppError('Selected product variant is unavailable.', 400, 'VARIANT_NOT_FOUND');
      }
      availableStock = Number(matchedVariant.stock_quantity || 0);
      resolvedVariantId = Number(matchedVariant.id);
    }

    const safeQty = Math.max(1, Math.min(20, Number(quantity || 1)));
    const existingCart = await cartRepository.getCartDetails(user.id);
    const existingLine = (existingCart.items || []).find(
      (line) =>
        Number(line.product_id) === Number(product.id) &&
        (line.variant_id ?? null) === resolvedVariantId
    );
    const desiredTotalQty = Number(existingLine?.quantity || 0) + safeQty;

    if (availableStock < desiredTotalQty) {
      throw new AppError(
        `Insufficient stock for "${product.name}". Available stock: ${availableStock}.`,
        409,
        'OUT_OF_STOCK'
      );
    }

    await cartRepository.addItem(user.id, {
      productId: Number(product.id),
      variantId: resolvedVariantId,
      quantity: safeQty,
    });
    outcomeMessage = formatActionReply(language, 'added', { name: product.name, qty: safeQty });
  } else if (action === 'update_cart_qty') {
    let targetItem = null;
    if (itemId) {
      targetItem = await cartRepository.findCartItem(user.id, Number(itemId));
    } else if (productId) {
      const cart = await cartRepository.getCartDetails(user.id);
      const found = (cart.items || []).find((i) => Number(i.product_id) === Number(productId));
      if (found) {
        targetItem = {
          id: found.item_id,
          product_id: found.product_id,
          variant_id: found.variant_id,
          quantity: found.quantity,
          name: found.name,
        };
      }
    }
    if (!targetItem) {
      throw new AppError('Cart item not found in your shopping bag.', 404, 'CART_ITEM_NOT_FOUND');
    }

    const safeQty = Number(quantity);
    if (safeQty <= 0) {
      await cartRepository.removeItem(user.id, targetItem.id);
      outcomeMessage = formatActionReply(language, 'removed', { name: targetItem.name || 'item' });
    } else {
      const product = await productRepository.findById(targetItem.product_id);
      if (!product || !product.is_active) {
        throw new AppError('Product is no longer active.', 404, 'PRODUCT_NOT_FOUND');
      }
      let availableStock = Number(product.stock_quantity || 0);
      if (targetItem.variant_id) {
        const matchedVar = (product.variants || []).find(
          (v) => Number(v.id) === Number(targetItem.variant_id)
        );
        availableStock = Number(matchedVar?.stock_quantity || 0);
      }
      if (safeQty > availableStock) {
        throw new AppError(
          `Only ${availableStock} unit(s) available for "${product.name}".`,
          409,
          'OUT_OF_STOCK'
        );
      }
      await cartRepository.updateItemQuantity(user.id, targetItem.id, safeQty);
      outcomeMessage = formatActionReply(language, 'updated', { name: product.name, qty: safeQty });
    }
  } else if (action === 'remove_from_cart') {
    let targetItemId = itemId ? Number(itemId) : null;
    let itemName = 'item';
    const cart = await cartRepository.getCartDetails(user.id);
    if (!targetItemId && productId) {
      const found = (cart.items || []).find((i) => Number(i.product_id) === Number(productId));
      if (found) {
        targetItemId = Number(found.item_id);
        itemName = found.name;
      }
    } else if (targetItemId) {
      const found = (cart.items || []).find((i) => Number(i.item_id) === targetItemId);
      if (found) itemName = found.name;
    }

    if (!targetItemId) {
      throw new AppError('Item was not found in your shopping bag.', 404, 'CART_ITEM_NOT_FOUND');
    }

    const removed = await cartRepository.removeItem(user.id, targetItemId);
    if (!removed) {
      throw new AppError('Cart item not found.', 404, 'CART_ITEM_NOT_FOUND');
    }
    outcomeMessage = formatActionReply(language, 'removed', { name: itemName });
  }

  const updatedCart = await cartRepository.getCartDetails(user.id);
  const result = {
    action,
    executed: true,
    reply: outcomeMessage,
    cart: updatedCart,
  };
  storeActionResult(user.id, requestId, result);
  return result;
}

module.exports = {
  ALLOWED_ACTIONS,
  executeConfirmedVoiceAction,
};
