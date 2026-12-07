const brand = require('../config/brand');
const aiProvider = require('./aiProvider');
const productRepository = require('../repositories/productRepository');
const cartRepository = require('../repositories/cartRepository');
const orderRepository = require('../repositories/orderRepository');
const { parseVoiceIntent } = require('./voiceIntentService');

function formatCurrency(value) {
  return `₹${Number(value || 0).toLocaleString('en-IN')}`;
}

function effectivePrice(product) {
  const sale = product.sale_price !== null && product.sale_price !== undefined ? Number(product.sale_price) : null;
  const base = Number(product.price || 0);
  return sale !== null && sale < base ? sale : base;
}

function serializeVoiceProduct(product) {
  return {
    id: product.id,
    name: product.name,
    slug: product.slug,
    sku: product.sku,
    category_name: product.category_name,
    category_slug: product.category_slug,
    department: product.department,
    price: Number(product.price),
    sale_price: product.sale_price !== null ? Number(product.sale_price) : null,
    stock_quantity: Number(product.stock_quantity || 0),
    material: product.material || null,
    color: product.color || null,
    size: product.size || null,
    skin_type: product.skin_type || null,
    ingredients: product.ingredients || null,
    short_description: product.short_description || null,
    primary_image: product.primary_image || product.images?.[0]?.image_url || null,
    images: (product.images || []).slice(0, 3),
    variants: product.variants || [],
  };
}

function localized(language, dict) {
  return dict[language] || dict.en;
}

function getAssistantStatus() {
  const aiStatus = aiProvider.getAiStatus();
  return {
    configured: aiStatus.configured,
    provider: aiStatus.provider,
    fallbackMode: 'deterministic-multilingual',
    supportedLanguages: [
      { code: 'en', label: 'English', speechLocale: 'en-IN' },
      { code: 'hi', label: 'हिन्दी', speechLocale: 'hi-IN' },
      { code: 'hinglish', label: 'Hinglish', speechLocale: 'en-IN' },
    ],
    speechNote:
      'Hinglish shares en-IN / hi-IN browser speech recognition and applies multilingual intent normalization server-side.',
    notice: aiStatus.configured
      ? `Voice concierge active with ${aiStatus.provider} conversational enhancement.`
      : 'Deterministic multilingual concierge is active (AI_PROVIDER=none). Advanced open-ended AI conversation requires configuring an AI provider key.',
  };
}

async function searchCatalogueMatches({ keywords, category, department, minPrice, maxPrice, limit = 6 }) {
  const result = await productRepository.listProducts({
    q: keywords || undefined,
    category: category || undefined,
    department: !category && department ? department : undefined,
    minPrice: minPrice ?? undefined,
    maxPrice: maxPrice ?? undefined,
    inStock: 'true',
    page: 1,
    limit,
  });

  if (result.items.length > 0 || !keywords) {
    return result;
  }

  // Fallback broadening if full phrase didn't match SKU/title
  const broadestToken = keywords
    .split(/\s+/)
    .find((t) => t.length >= 3);
  if (!broadestToken || broadestToken === keywords) {
    return result;
  }
  return productRepository.listProducts({
    q: broadestToken,
    category: category || undefined,
    department: !category && department ? department : undefined,
    minPrice: minPrice ?? undefined,
    maxPrice: maxPrice ?? undefined,
    inStock: 'true',
    page: 1,
    limit,
  });
}

async function handleVoiceMessage({ user = null, body }) {
  const { message, language = 'en' } = body;
  const parsed = parseVoiceIntent(message, language);
  const lang = parsed.language;
  const aiStatus = aiProvider.getAiStatus();

  const baseMeta = {
    language: lang,
    intent: parsed.intent,
    aiProviderConfigured: aiStatus.configured,
    aiProvider: aiStatus.provider,
    fallbackNotice: aiStatus.configured
      ? null
      : 'Using curated catalogue search (advanced free-form AI requires provider configuration).',
  };

  // 1. Blocked sensitive actions (payment, checkout, cancellation, refund, SQL)
  if (parsed.intent === 'blocked_sensitive_action') {
    const route =
      parsed.sensitiveActionType === 'order_modification'
        ? '/orders'
        : parsed.sensitiveActionType === 'checkout_payment'
          ? '/checkout'
          : '/account';
    return {
      ...baseMeta,
      reply: localized(lang, {
        en: 'For your security, checkout, payments, cancellations, refunds, and account changes cannot be authorized by voice alone. Please complete this step directly in our secure screen.',
        hi: 'आपकी सुरक्षा के लिए चेकआउट, पेमेंट, ऑर्डर कैंसल, रिफंड या अकाउंट बदलाव केवल आवाज़ से अधिकृत नहीं किए जा सकते। कृपया इसे सुरक्षित स्क्रीन पर पूरा करें।',
        hinglish: 'Aapki security ke liye payment, checkout, order cancel ya account changes sirf voice se approve nahi kiye ja sakte. Please ye step secure page par complete karein.',
      }),
      products: [],
      requiresManualUiAction: true,
      suggestedRoute: route,
    };
  }

  // 2. Greeting
  if (parsed.intent === 'greeting') {
    return {
      ...baseMeta,
      reply: localized(lang, {
        en: `Welcome to ${brand.name}. Ask me in English, Hindi, or Hinglish to discover fine jewellery, accessories, or skincare, compare pieces, check stock, or review your bag and orders.`,
        hi: `${brand.name} में आपका स्वागत है। आप मुझसे अंग्रेज़ी, हिन्दी या हिंग्लिश में गहने, एक्सेसरीज़ या स्किनकेयर खोजने, तुलना करने, स्टॉक जांचने या बैग व ऑर्डर देखने के लिए कह सकते हैं।`,
        hinglish: `${brand.name} mein aapka swagat hai! Aap English, Hindi ya Hinglish mein jewellery, beauty products search kar sakte hain, price filter laga sakte hain ya apna bag aur orders dekh sakte hain.`,
      }),
      products: [],
    };
  }

  // 3. Policy & Support info
  if (parsed.intent === 'policy_info') {
    return {
      ...baseMeta,
      reply: localized(lang, {
        en: `${brand.name} offers complimentary shipping on orders above ₹2,999 (₹149 below that), Cash on Delivery on eligible items, and a 7-day unused, sealed-packaging return window from your Orders page.`,
        hi: `${brand.name} ₹2,999 से ऊपर के ऑर्डर पर मुफ्त शिपिंग (उससे कम पर ₹149) और बिना खुले/बिना उपयोग किए गए उत्पादों पर डिलीवरी के 7 दिनों के भीतर रिटर्न की सुविधा देता है।`,
        hinglish: `${brand.name} ₹2,999 se upar free shipping (uske neeche ₹149), Cash on Delivery, aur unused sealed items par 7-day return policy offer karta hai.`,
      }),
      products: [],
      suggestedRoute: '/policies',
    };
  }

  if (parsed.intent === 'support_info') {
    return {
      ...baseMeta,
      reply: localized(lang, {
        en: `You can reach our Atelier Concierge at ${brand.supportEmail} for order help, sizing advice, or care guidance.`,
        hi: `ऑर्डर सहायता या उत्पाद जानकारी के लिए आप हमारे एटेलियर सपोर्ट से ${brand.supportEmail} पर संपर्क कर सकते हैं।`,
        hinglish: `Kisi bhi order help ya product guidance ke liye aap hamare support email ${brand.supportEmail} par contact kar sakte hain.`,
      }),
      products: [],
      suggestedRoute: '/contact',
    };
  }

  // 4. Orders & Delivery Status (strictly authenticated + owner-scoped)
  if (parsed.intent === 'view_orders' || parsed.intent === 'order_status') {
    if (!user) {
      return {
        ...baseMeta,
        authRequired: true,
        suggestedRoute: '/login',
        reply: localized(lang, {
          en: 'Please sign in first to view your private order history and delivery status.',
          hi: 'अपने ऑर्डर और डिलीवरी की स्थिति देखने के लिए कृपया पहले साइन इन करें।',
          hinglish: 'Apne orders aur delivery status dekhne ke liye please pehle login karein.',
        }),
        products: [],
      };
    }

    const orders = await orderRepository.listOrdersByUser(user.id);
    if (!orders.length) {
      return {
        ...baseMeta,
        orders: [],
        reply: localized(lang, {
          en: 'You have not placed any orders with us yet.',
          hi: 'आपने अभी तक कोई ऑर्डर नहीं दिया है।',
          hinglish: 'Aapne abhi tak koi order place nahi kiya hai.',
        }),
        products: [],
      };
    }

    const filteredOrders = parsed.orderNumber
      ? orders.filter((o) => String(o.order_number).toUpperCase() === parsed.orderNumber)
      : orders.slice(0, 3);

    if (parsed.orderNumber && !filteredOrders.length) {
      return {
        ...baseMeta,
        orders: [],
        reply: localized(lang, {
          en: `No order matching ${parsed.orderNumber} was found under your account.`,
          hi: `आपके खाते में ऑर्डर ${parsed.orderNumber} नहीं मिला।`,
          hinglish: `Aapke account mein order ${parsed.orderNumber} nahi mila.`,
        }),
        products: [],
      };
    }

    const latest = filteredOrders[0];
    return {
      ...baseMeta,
      orders: filteredOrders.map((o) => ({
        id: o.id,
        order_number: o.order_number,
        status: o.status,
        payment_status: o.payment_status,
        total_amount: Number(o.total_amount),
        created_at: o.created_at,
        item_count: (o.items || []).length,
      })),
      suggestedRoute: `/orders/${latest.id}`,
      reply: localized(lang, {
        en: `Your latest order ${latest.order_number} is currently "${latest.status}" (total ${formatCurrency(latest.total_amount)}, payment ${latest.payment_status}).`,
        hi: `आपका नवीनतम ऑर्डर ${latest.order_number} अभी "${latest.status}" स्थिति में है (कुल ${formatCurrency(latest.total_amount)}, भुगतान ${latest.payment_status})।`,
        hinglish: `Aapka latest order ${latest.order_number} abhi "${latest.status}" status mein hai (total ${formatCurrency(latest.total_amount)}, payment ${latest.payment_status}).`,
      }),
      products: [],
    };
  }

  // 5. Cart summary (strictly authenticated)
  if (parsed.intent === 'view_cart') {
    if (!user) {
      return {
        ...baseMeta,
        authRequired: true,
        suggestedRoute: '/login',
        reply: localized(lang, {
          en: 'Please sign in to inspect your personal shopping bag.',
          hi: 'अपना शॉपिंग बैग देखने के लिए कृपया साइन इन करें।',
          hinglish: 'Apna shopping bag dekhne ke liye please pehle sign in karein.',
        }),
        products: [],
      };
    }

    const cart = await cartRepository.getCartDetails(user.id);
    if (!cart.items.length) {
      return {
        ...baseMeta,
        cart,
        reply: localized(lang, {
          en: 'Your shopping bag is currently empty.',
          hi: 'आपका शॉपिंग बैग अभी खाली है।',
          hinglish: 'Aapka shopping bag abhi empty hai.',
        }),
        products: [],
      };
    }

    return {
      ...baseMeta,
      cart,
      suggestedRoute: '/cart',
      reply: localized(lang, {
        en: `You have ${cart.summary.itemCount} item(s) in your bag with a subtotal of ${formatCurrency(cart.summary.subtotal)} (estimated total ${formatCurrency(cart.summary.estimatedTotal)}).`,
        hi: `आपके बैग में ${cart.summary.itemCount} उत्पाद हैं जिनका उप-योग ${formatCurrency(cart.summary.subtotal)} और अनुमानित कुल ${formatCurrency(cart.summary.estimatedTotal)} है।`,
        hinglish: `Aapke bag mein ${cart.summary.itemCount} item(s) hain, subtotal ${formatCurrency(cart.summary.subtotal)} aur estimated total ${formatCurrency(cart.summary.estimatedTotal)} hai.`,
      }),
      products: [],
    };
  }

  // 6. Cart mutation intents (add / remove / update_qty -> authenticate & return confirmation proposal)
  if (
    parsed.intent === 'add_to_cart' ||
    parsed.intent === 'remove_from_cart' ||
    parsed.intent === 'update_cart_qty'
  ) {
    if (!user) {
      return {
        ...baseMeta,
        authRequired: true,
        suggestedRoute: '/login',
        reply: localized(lang, {
          en: 'Please sign in first before modifying your shopping bag.',
          hi: 'अपने शॉपिंग बैग में बदलाव करने से पहले कृपया साइन इन करें।',
          hinglish: 'Bag mein item add ya update karne ke liye please pehle login karein.',
        }),
        products: [],
      };
    }

    if (parsed.intent === 'add_to_cart') {
      let serialized = [];
      if (!parsed.keywords && !parsed.category && body.currentProductSlug) {
        const ctxProduct = await productRepository.findBySlug(body.currentProductSlug);
        if (ctxProduct && ctxProduct.is_active) {
          serialized = [serializeVoiceProduct(ctxProduct)];
        }
      }
      if (!serialized.length && !parsed.keywords && !parsed.category) {
        return {
          ...baseMeta,
          products: [],
          reply: localized(lang, {
            en: 'Which product would you like me to add to your bag? Open a product page or say its name.',
            hi: 'आप किस उत्पाद को अपने बैग में जोड़ना चाहते हैं? कृपया उत्पाद खोलें या उसका नाम बताएं।',
            hinglish: 'Aap kaunsa product bag mein add karna chahte hain? Product page kholein ya naam batayein.',
          }),
        };
      }
      if (!serialized.length) {
        const searchRes = await searchCatalogueMatches({
          keywords: parsed.keywords,
          category: parsed.category,
          limit: 4,
        });
        serialized = searchRes.items.map(serializeVoiceProduct);
      }
      if (!serialized.length) {
        return {
          ...baseMeta,
          products: [],
          reply: localized(lang, {
            en: 'I could not find an in-stock product matching that name. Try mentioning the product name or category.',
            hi: 'उस नाम से मिलता-जुलता उपलब्ध उत्पाद नहीं मिला। कृपया उत्पाद का नाम या श्रेणी स्पष्ट बताएं।',
            hinglish: 'Us naam ka in-stock product nahi mila. Please exact product name ya category batayein.',
          }),
        };
      }

      const first = serialized[0];
      const exactOrSingle = serialized.length === 1;
      return {
        ...baseMeta,
        products: serialized,
        pendingAction: {
          action: 'add_to_cart',
          ambiguous: !exactOrSingle,
          productId: first.id,
          variantId: null,
          quantity: parsed.quantity || 1,
          candidates: serialized.map((p) => ({
            id: p.id,
            name: p.name,
            price: effectivePrice(p),
            stock_quantity: p.stock_quantity,
            slug: p.slug,
            primary_image: p.primary_image,
          })),
        },
        reply: exactOrSingle
          ? localized(lang, {
              en: `Confirm adding ${parsed.quantity || 1} × ${first.name} (${formatCurrency(effectivePrice(first))}) to your bag?`,
              hi: `क्या मैं ${first.name} (${formatCurrency(effectivePrice(first))}) आपके बैग में जोड़ दूं?`,
              hinglish: `Kya main ${parsed.quantity || 1} × ${first.name} (${formatCurrency(effectivePrice(first))}) aapke bag mein add kar doon?`,
            })
          : localized(lang, {
              en: `I found ${serialized.length} matching products. Please select and confirm which one to add to your bag.`,
              hi: `मुझे ${serialized.length} मिलते-जुलते उत्पाद मिले हैं। कृपया चुनें और पुष्टि करें।`,
              hinglish: `Mujhe ${serialized.length} matching products mile hain. Please choose aur confirm karein.`,
            }),
      };
    }

    // remove_from_cart or update_cart_qty operate on user's current bag items
    const cart = await cartRepository.getCartDetails(user.id);
    if (!cart.items.length) {
      return {
        ...baseMeta,
        cart,
        products: [],
        reply: localized(lang, {
          en: 'Your shopping bag is currently empty.',
          hi: 'आपका शॉपिंग बैग अभी खाली है।',
          hinglish: 'Aapka shopping bag abhi empty hai.',
        }),
      };
    }

    const q = (parsed.keywords || '').toLowerCase();
    const matchedItems = q
      ? cart.items.filter((it) => it.name.toLowerCase().includes(q) || it.slug.toLowerCase().includes(q))
      : cart.items;
    const candidate = matchedItems[0] || cart.items[0];

    let nextQty = candidate.quantity;
    if (parsed.intent === 'remove_from_cart') {
      nextQty = 0;
    } else if (parsed.deltaDirection === 'decrease') {
      nextQty = Math.max(0, Number(candidate.quantity) - (parsed.quantity || 1));
    } else if (parsed.deltaDirection === 'increase') {
      nextQty = Math.min(20, Number(candidate.quantity) + (parsed.quantity || 1));
    } else if (parsed.quantity !== null && parsed.quantity !== undefined) {
      nextQty = Number(parsed.quantity);
    }

    return {
      ...baseMeta,
      cart,
      pendingAction: {
        action: parsed.intent === 'remove_from_cart' || nextQty === 0 ? 'remove_from_cart' : 'update_cart_qty',
        ambiguous: matchedItems.length !== 1 && cart.items.length > 1,
        itemId: candidate.item_id,
        productId: candidate.product_id,
        quantity: nextQty,
        candidates: (matchedItems.length ? matchedItems : cart.items).map((it) => ({
          itemId: it.item_id,
          id: it.product_id,
          name: it.name,
          price: it.unit_price,
          quantity: nextQty === 0 ? 0 : nextQty,
          currentQuantity: it.quantity,
          primary_image: it.image_url,
          slug: it.slug,
        })),
      },
      products: [],
      reply:
        parsed.intent === 'remove_from_cart' || nextQty === 0
          ? localized(lang, {
              en: `Confirm removing ${candidate.name} from your shopping bag?`,
              hi: `क्या आप ${candidate.name} को अपने बैग से हटाना चाहते हैं?`,
              hinglish: `Kya aap ${candidate.name} ko bag se remove karna chahte hain?`,
            })
          : localized(lang, {
              en: `Confirm updating ${candidate.name} quantity from ${candidate.quantity} to ${nextQty}?`,
              hi: `क्या आप ${candidate.name} की मात्रा ${candidate.quantity} से ${nextQty} करना चाहते हैं?`,
              hinglish: `Kya aap ${candidate.name} ki quantity ${candidate.quantity} se ${nextQty} update karna chahte hain?`,
            }),
    };
  }

  // 7. Compare two products
  if (parsed.intent === 'compare_products') {
    let itemsToCompare = [];
    if (parsed.compareTargets) {
      const [leftRes, rightRes] = await Promise.all([
        searchCatalogueMatches({ keywords: parsed.compareTargets[0], limit: 1 }),
        searchCatalogueMatches({ keywords: parsed.compareTargets[1], limit: 1 }),
      ]);
      if (leftRes.items[0]) itemsToCompare.push(leftRes.items[0]);
      if (rightRes.items[0] && rightRes.items[0].id !== leftRes.items[0]?.id) {
        itemsToCompare.push(rightRes.items[0]);
      }
    }
    if (itemsToCompare.length < 2) {
      const fallbackRes = await searchCatalogueMatches({
        keywords: parsed.keywords,
        category: parsed.category,
        limit: 2,
      });
      itemsToCompare = fallbackRes.items.slice(0, 2);
    }

    const serialized = itemsToCompare.map(serializeVoiceProduct);
    if (serialized.length < 2) {
      return {
        ...baseMeta,
        products: serialized,
        reply: localized(lang, {
          en: 'Please name two products or a category so I can compare their verified prices, materials, and stock.',
          hi: 'तुलना के लिए कृपया दो उत्पादों के नाम या एक श्रेणी बताएं।',
          hinglish: 'Compare karne ke liye please do products ke naam ya ek category batayein.',
        }),
      };
    }

    const [a, b] = serialized;
    return {
      ...baseMeta,
      products: serialized,
      comparison: [a, b],
      reply: localized(lang, {
        en: `${a.name} (${formatCurrency(effectivePrice(a))}, ${a.material || a.category_name}, ${a.stock_quantity} in stock) vs. ${b.name} (${formatCurrency(effectivePrice(b))}, ${b.material || b.category_name}, ${b.stock_quantity} in stock).`,
        hi: `${a.name} (${formatCurrency(effectivePrice(a))}, स्टॉक: ${a.stock_quantity}) बनाम ${b.name} (${formatCurrency(effectivePrice(b))}, स्टॉक: ${b.stock_quantity})।`,
        hinglish: `${a.name} (${formatCurrency(effectivePrice(a))}, ${a.material || a.category_name}, stock ${a.stock_quantity}) vs ${b.name} (${formatCurrency(effectivePrice(b))}, ${b.material || b.category_name}, stock ${b.stock_quantity}).`,
      }),
    };
  }

  // 8. Product details & Stock check
  if (parsed.intent === 'product_details' || parsed.intent === 'check_stock') {
    let serialized = [];
    if (!parsed.keywords && !parsed.category && body.currentProductSlug) {
      const ctxProduct = await productRepository.findBySlug(body.currentProductSlug);
      if (ctxProduct && ctxProduct.is_active) {
        serialized = [serializeVoiceProduct(ctxProduct)];
      }
    }
    if (!serialized.length && !parsed.keywords && !parsed.category) {
      return {
        ...baseMeta,
        products: [],
        reply: localized(lang, {
          en: 'Please specify the product name or open a product page so I can share its exact price and stock.',
          hi: 'कृपया उत्पाद का नाम बताएं या प्रोडक्ट पेज खोलें ताकि मैं सही कीमत और स्टॉक बता सकूं।',
          hinglish: 'Please product ka naam batayein ya product page kholein taaki main exact price aur stock bata sakoon.',
        }),
      };
    }
    if (!serialized.length) {
      const searchRes = await searchCatalogueMatches({
        keywords: parsed.keywords,
        category: parsed.category,
        limit: 3,
      });
      serialized = searchRes.items.map(serializeVoiceProduct);
    }
    if (!serialized.length) {
      return {
        ...baseMeta,
        products: [],
        reply: localized(lang, {
          en: 'I could not locate a product matching that query. Try searching by name, jewellery type, or skincare step.',
          hi: 'उस नाम से मिलता उत्पाद नहीं मिला। कृपया उत्पाद का नाम या श्रेणी फिर से बताएं।',
          hinglish: 'Us query se matching product nahi mila. Please product name ya category try karein.',
        }),
      };
    }

    const p = serialized[0];
    const specPart = p.ingredients
      ? `Ingredients: ${p.ingredients}`
      : `Material: ${p.material || 'Curated finish'}`;
    return {
      ...baseMeta,
      products: serialized,
      reply:
        parsed.intent === 'check_stock'
          ? localized(lang, {
              en: `${p.name} is priced at ${formatCurrency(effectivePrice(p))} and currently has ${p.stock_quantity} unit(s) available in stock.`,
              hi: `${p.name} की कीमत ${formatCurrency(effectivePrice(p))} है और अभी ${p.stock_quantity} पीस स्टॉक में उपलब्ध हैं।`,
              hinglish: `${p.name} ki price ${formatCurrency(effectivePrice(p))} hai aur abhi ${p.stock_quantity} unit(s) stock mein available hain.`,
            })
          : localized(lang, {
              en: `${p.name} — ${formatCurrency(effectivePrice(p))} (${p.stock_quantity} in stock). ${p.short_description} ${specPart}.`,
              hi: `${p.name} — ${formatCurrency(effectivePrice(p))} (स्टॉक: ${p.stock_quantity})। ${p.short_description}`,
              hinglish: `${p.name} — ${formatCurrency(effectivePrice(p))} (${p.stock_quantity} in stock). ${p.short_description}`,
            }),
    };
  }

  // 9. Product discovery / price-filtered search
  const searchRes = await searchCatalogueMatches({
    keywords: parsed.category || parsed.department ? '' : parsed.keywords,
    category: parsed.category,
    department: parsed.department,
    minPrice: parsed.minPrice,
    maxPrice: parsed.maxPrice,
    limit: 6,
  });

  // Fallback with keywords if category+keyword came empty
  let finalItems = searchRes.items;
  if (!finalItems.length && parsed.keywords) {
    const keywordOnly = await searchCatalogueMatches({
      keywords: parsed.keywords,
      minPrice: parsed.minPrice,
      maxPrice: parsed.maxPrice,
      limit: 6,
    });
    finalItems = keywordOnly.items;
  }

  const serialized = finalItems.map(serializeVoiceProduct);
  if (!serialized.length) {
    return {
      ...baseMeta,
      products: [],
      reply: localized(lang, {
        en: 'No matching in-stock items were found for that filter. Try adjusting your price range or category.',
        hi: 'इस फ़िल्टर के अनुसार कोई उपलब्ध उत्पाद नहीं मिला। कृपया कीमत या श्रेणी बदलकर देखें।',
        hinglish: 'Is filter ke liye abhi koi matching in-stock product nahi mila. Please price range ya category change karke dekhein.',
      }),
    };
  }

  const budgetPhrase = parsed.maxPrice
    ? localized(lang, {
        en: ` under ${formatCurrency(parsed.maxPrice)}`,
        hi: ` ${formatCurrency(parsed.maxPrice)} से कम में`,
        hinglish: ` ${formatCurrency(parsed.maxPrice)} ke neeche`,
      })
    : '';

  return {
    ...baseMeta,
    products: serialized,
    reply: localized(lang, {
      en: `I found ${serialized.length} curated product(s)${budgetPhrase}. Tap any card to view full details or add it to your bag.`,
      hi: `मुझे${budgetPhrase} ${serialized.length} उत्पाद मिले हैं। पूरा विवरण देखने के लिए किसी भी कार्ड पर टैप करें।`,
      hinglish: `Mujhe${budgetPhrase} ${serialized.length} curated product(s) mile hain. Details dekhne ke liye kisi bhi product par tap karein.`,
    }),
  };
}

module.exports = {
  getAssistantStatus,
  handleVoiceMessage,
};
