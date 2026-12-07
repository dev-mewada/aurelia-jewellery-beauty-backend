const CATEGORY_SYNONYMS = [
  { slug: 'earrings', terms: ['earring', 'earrings', 'jhumka', 'jhumke', 'stud', 'studs', 'hoop', 'hoops', 'bali', 'बाली', 'झुमका', 'झुमके', 'कान की बाली', 'इयररिंग', 'इयररिंग्स'] },
  { slug: 'necklaces', terms: ['necklace', 'necklaces', 'choker', 'haar', 'हार', 'नेकलेस', 'गले का हार'] },
  { slug: 'rings', terms: ['ring', 'rings', 'anguthi', 'अंगूठी', 'रिंग', 'रिंग्स'] },
  { slug: 'bracelets', terms: ['bracelet', 'bracelets', 'wristlet', 'ब्रेसलेट', 'कलाई'] },
  { slug: 'bangles', terms: ['bangle', 'bangles', 'kangan', 'kada', 'payal', 'चूड़ी', 'चूड़ियां', 'कंगन', 'कड़ा'] },
  { slug: 'pendants', terms: ['pendant', 'pendants', 'locket', 'medallion', 'लॉकेट', 'पेंडेंट'] },
  { slug: 'chains', terms: ['chain', 'chains', 'चैन', 'चेन'] },
  { slug: 'anklets', terms: ['anklet', 'anklets', 'payal', 'पायल'] },
  { slug: 'watches', terms: ['watch', 'watches', 'timepiece', 'घड़ी', 'वॉच'] },
  { slug: 'bags', terms: ['bag', 'bags', 'handbag', 'tote', 'clutch', 'crossbody', 'बैग', 'हैंडबैग', 'पर्स'] },
  { slug: 'wallets', terms: ['wallet', 'wallets', 'cardholder', 'बटुआ', 'वॉलेट'] },
  { slug: 'sunglasses', terms: ['sunglass', 'sunglasses', 'eyewear', 'shades', 'चश्मा', 'सनग्लास'] },
  { slug: 'hair-accessories', terms: ['claw clip', 'scrunchie', 'hairpin', 'hair accessory', 'hair accessories', 'हेयर क्लिप'] },
  { slug: 'fashion-accessories', terms: ['scarf', 'belt', 'fashion accessory', 'fashion accessories', 'स्काफ', 'बेल्ट'] },
  { slug: 'face-wash', terms: ['face wash', 'facewash', 'फेस वॉश'] },
  { slug: 'face-cream', terms: ['face cream', 'night cream', 'day cream', 'फेस क्रीम'] },
  { slug: 'moisturizers', terms: ['moisturizer', 'moisturizers', 'moisturiser', 'lotion', 'मॉइस्चराइजर'] },
  { slug: 'serums', terms: ['serum', 'serums', 'vitamin c', 'niacinamide', 'hyaluronic', 'सीरम'] },
  { slug: 'sunscreen', terms: ['sunscreen', 'spf', 'sun cream', 'सनस्क्रीन'] },
  { slug: 'cleansers', terms: ['cleanser', 'cleansers', 'cleansing oil', 'balm', 'micellar', 'क्लींजर'] },
  { slug: 'toners', terms: ['toner', 'toners', 'mist', 'essence', 'टोनर'] },
  { slug: 'makeup', terms: ['makeup', 'lipstick', 'mascara', 'blush', 'eyeshadow', 'foundation', 'मेकअप', 'लिपस्टिक'] },
  { slug: 'lip-care', terms: ['lip care', 'lip balm', 'lip oil', 'lip mask', 'लिप बाम'] },
  { slug: 'body-care', terms: ['body care', 'body lotion', 'body oil', 'scrub', 'बॉडी लोशन'] },
  { slug: 'hair-care', terms: ['hair care', 'hair oil', 'shampoo', 'scalp', 'हेयर ऑयल', 'शैंपू'] },
  { slug: 'skincare', terms: ['skincare', 'skin care', 'स्किनकेयर', 'स्किन केयर'] },
  { slug: 'men-jewellery', terms: ['men jewellery', 'mens jewellery', 'men jewelry', 'signet'] },
  { slug: 'women-jewellery', terms: ['women jewellery', 'womens jewellery', 'women jewelry'] },
  { slug: 'girls-jewellery', terms: ['girls jewellery', 'girls jewelry'] },
  { slug: 'kids-jewellery', terms: ['kids jewellery', 'kids jewelry', 'baby bangle'] },
];

const DEPARTMENT_SYNONYMS = [
  { department: 'jewellery', terms: ['jewellery', 'jewelry', 'jewels', 'gold', 'silver', 'pearl', 'गहने', 'ज्वेलरी', 'सोना', 'चांदी'] },
  { department: 'beauty', terms: ['beauty', 'cosmetic', 'cosmetics', 'ब्यूटी', 'सौंदर्य'] },
  { department: 'accessories', terms: ['accessory', 'accessories', 'एक्सेसरीज', 'सामान'] },
];

const HINGLISH_MARKERS = [
  'dikhao', 'dikha', 'dikhaiye', 'batao', 'bata', 'bataiye', 'chahiye', 'karo', 'kardo', 'kar do',
  'daalo', 'dalo', 'hatao', 'nikalo', 'mera', 'meri', 'mere', 'neeche', 'andar',
  'ke andar', 'ke beech', 'kitna', 'kitne', 'kya hai', 'hai kya', 'sasta',
  'aur', 'wala', 'wali', 'banao', 'bhej', 'order dikhao', 'bag mein', 'cart mein', 'rupaye',
];

function normalizeText(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function detectEffectiveLanguage(rawText, requestedLanguage = 'en') {
  const text = normalizeText(rawText);
  if (/[\u0900-\u097F]/.test(text)) return 'hi';
  if (HINGLISH_MARKERS.some((marker) => text.includes(marker))) return 'hinglish';
  if (requestedLanguage === 'hi' || requestedLanguage === 'hinglish') return requestedLanguage;
  return 'en';
}

function extractPriceRange(text) {
  const betweenMatch =
    text.match(/(?:between|from|₹|rs\.?|inr)?\s*(\d{3,6})\s*(?:and|to|-|se)\s*(?:₹|rs\.?|inr)?\s*(\d{3,6})(?:\s*(?:ke beech|tak|rupees|inr))?/i);
  if (betweenMatch) {
    const a = Number(betweenMatch[1]);
    const b = Number(betweenMatch[2]);
    return {
      minPrice: Math.min(a, b),
      maxPrice: Math.max(a, b),
    };
  }

  const underMatch = text.match(
    /(?:under|below|less than|within|max|upto|up to|ke neeche|ke niche|se kam|ke andar|andar|तक|नीचे|कम)\s*(?:₹|rs\.?|inr|rupaye|rupees)?\s*(\d{3,6})/i
  );
  if (underMatch) {
    return { minPrice: null, maxPrice: Number(underMatch[1]) };
  }

  const hindiUnderPrefix = text.match(/(?:₹|rs\.?|inr)?\s*(\d{3,6})\s*(?:rupaye|rupees|rs|inr)?\s*(?:ke neeche|ke niche|se kam|ke andar|andar|tak|से कम|के नीचे|तक)/i);
  if (hindiUnderPrefix) {
    return { minPrice: null, maxPrice: Number(hindiUnderPrefix[1]) };
  }

  const aboveMatch = text.match(/(?:above|over|more than|min|starting|se upar|se zyada|ज्यादा|ऊपर)\s*(?:₹|rs\.?|inr)?\s*(\d{3,6})/i);
  if (aboveMatch) {
    return { minPrice: Number(aboveMatch[1]), maxPrice: null };
  }

  return { minPrice: null, maxPrice: null };
}

function extractQuantity(text) {
  const match = text.match(/(?:quantity|qty|set|make|update|increase|decrease|to|badhao|ghatao)?\s*\b([1-9]|1[0-9]|20)\b(?:\s*(?:pcs|pieces|items|qty|बार|पीस))?/i);
  if (!match) return null;
  const num = Number(match[1]);
  // Avoid mistaking a price like 2000 for quantity
  if (num > 20) return null;
  if (/(?:under|below|between|above|over|rs|₹|inr|\d{3,6})/i.test(text) && !/\b(?:qty|quantity|pieces|pcs|increase|decrease|update|make|add)\b/i.test(text)) {
    return null;
  }
  return num;
}

function extractCategoryAndDepartment(text) {
  let matchedCategory = null;
  for (const entry of CATEGORY_SYNONYMS) {
    if (entry.terms.some((term) => text.includes(term))) {
      matchedCategory = entry.slug;
      break;
    }
  }

  let matchedDepartment = null;
  for (const entry of DEPARTMENT_SYNONYMS) {
    if (entry.terms.some((term) => text.includes(term))) {
      matchedDepartment = entry.department;
      break;
    }
  }

  return { category: matchedCategory, department: matchedDepartment };
}

function extractCompareTargets(text) {
  const vsMatch = text.match(/(?:compare|between|tulna|तुलना)?\s*(.+?)\s+(?:vs\.?|versus|and|or|aur|और)\s+(.+)/i);
  if (!vsMatch) return null;
  const clean = (s) =>
    s
      .replace(/\b(compare|between|please|karo|kijiye|products|items|the|two)\b/gi, '')
      .trim();
  const left = clean(vsMatch[1]);
  const right = clean(vsMatch[2]);
  if (left.length >= 2 && right.length >= 2) {
    return [left, right];
  }
  return null;
}

function extractSearchKeywords(text) {
  const stopWords = new Set([
    'show', 'me', 'find', 'search', 'looking', 'for', 'need', 'want', 'buy', 'please',
    'can', 'you', 'give', 'tell', 'about', 'explain', 'details', 'detail', 'check',
    'stock', 'available', 'availability', 'price', 'in', 'a', 'an', 'the', 'of', 'to',
    'add', 'bag', 'cart', 'my', 'from', 'remove', 'delete', 'increase', 'decrease',
    'quantity', 'qty', 'update', 'change', 'under', 'below', 'between', 'above', 'rs',
    'inr', 'products', 'product', 'items', 'item', 'some', 'best', 'good', 'with',
    'dikhao', 'dikha', 'dikhaiye', 'batao', 'bataiye', 'chahiye', 'karo', 'kardo', 'daalo', 'dalo', 'hatao',
    'nikalo', 'mein', 'ke', 'ki', 'ka', 'ko', 'ye', 'yeh', 'is', 'neeche', 'niche', 'andar', 'se', 'aur',
    'kya', 'hai', 'mujhe', 'mere', 'mera', 'meri', 'rupaye', 'rupees', 'latest', 'this', 'that', 'show',
    'दिखाओ', 'बताओ', 'चाहिए', 'में', 'के', 'का', 'की', 'करो',
  ]);

  const tokens = text
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && !stopWords.has(t) && !/^\d+$/.test(t));

  return tokens.join(' ').trim();
}

function parseVoiceIntent(rawMessage, requestedLanguage = 'en') {
  const text = normalizeText(rawMessage);
  const language = detectEffectiveLanguage(rawMessage, requestedLanguage);
  const { minPrice, maxPrice } = extractPriceRange(text);
  const { category, department } = extractCategoryAndDepartment(text);
  const quantity = extractQuantity(text);
  const orderMatch = rawMessage.match(/\b(AUR-\d{8}-[A-Z0-9]{4,10})\b/i);
  const orderNumber = orderMatch ? orderMatch[1].toUpperCase() : null;

  // 1. Sensitive action guardrails (NEVER authorize payments/SQL/cancel/refund/password via voice)
  if (
    /\b(pay|payment|checkout|place order|complete order|authorize card|upi|cod confirm|cancel order|refund|password|reset password|delete account|sql|drop table|admin)\b/i.test(text) ||
    /(पेमेंट|चेकआउट|ऑर्डर कैंसल|रिफंड|पासवर्ड)/i.test(text)
  ) {
    return {
      intent: 'blocked_sensitive_action',
      language,
      text,
      requiresManualUiAction: true,
      sensitiveActionType:
        /\b(cancel|refund)\b/i.test(text) || /(कैंसल|रिफंड)/.test(text)
          ? 'order_modification'
          : /\b(pay|payment|checkout|place order|upi|cod confirm)\b/i.test(text) || /(पेमेंट|चेकआउट)/.test(text)
            ? 'checkout_payment'
            : 'account_security',
    };
  }

  // 2. Cart mutation intents checked BEFORE view_cart so "Add to my cart" isn't shadowed by "my cart"
  if (
    (/\b(remove|delete)\b/i.test(text) && /\b(cart|bag)\b/i.test(text)) ||
    /\b(hatao|nikalo)\b/i.test(text) ||
    /(हटाओ|निकालो)/.test(text)
  ) {
    return {
      intent: 'remove_from_cart',
      language,
      text,
      keywords: extractSearchKeywords(text),
      category,
    };
  }

  if (
    /\b(increase|decrease|reduce|increment|decrement|update quantity|change quantity)\b/i.test(text) ||
    /\b(badhao|kam karo|ghatao)\b/i.test(text) ||
    /(बढ़ाओ|कम करो|मात्रा)/.test(text)
  ) {
    const deltaDirection =
      /\b(decrease|reduce|decrement|kam karo|ghatao)\b/i.test(text) || /(कम करो)/.test(text)
        ? 'decrease'
        : /\b(increase|increment|badhao)\b/i.test(text) || /(बढ़ाओ)/.test(text)
          ? 'increase'
          : 'set';
    return {
      intent: 'update_cart_qty',
      language,
      text,
      deltaDirection,
      quantity,
      keywords: extractSearchKeywords(text),
      category,
    };
  }

  if (
    /\b(add to cart|add to bag|add this|add .* to cart|add .* to bag|add .* to my cart|add .* to my bag|buy this)\b/i.test(text) ||
    /\b(cart mein .*add|bag mein .*add|cart mein daalo|cart mein dalo|bag mein daalo|bag mein dalo|add karo|add kar do)\b/i.test(text) ||
    /(कार्ट में डालो|बैग में डालो|कार्ट में जोड़ें)/.test(text)
  ) {
    return {
      intent: 'add_to_cart',
      language,
      text,
      quantity: quantity || 1,
      keywords: extractSearchKeywords(text),
      category,
    };
  }

  // 3. Cart summary / view cart
  if (
    /\b(cart summary|show cart|view cart|my cart|what is in my cart|my bag|show bag|view bag|cart total)\b/i.test(text) ||
    /(मेरा कार्ट|बैग दिखाओ|कार्ट टोटल|cart dikhao|bag dikhao|cart mein kya|bag mein kya)/i.test(text)
  ) {
    return { intent: 'view_cart', language, text };
  }

  // 6. Orders / Delivery status
  if (
    /\b(order status|recent orders|my orders|track order|delivery status|where is my order|my order)\b/i.test(text) ||
    /\b(mera order|mere orders|order dikhao|order status kya hai|delivery kab)\b/i.test(text) ||
    /(मेरा ऑर्डर|मेरे ऑर्डर|ऑर्डर स्टेटस|डिलीवरी)/.test(text) ||
    orderNumber
  ) {
    return {
      intent: orderNumber || /\b(status|track|delivery|kab)\b/i.test(text) ? 'order_status' : 'view_orders',
      language,
      text,
      orderNumber,
    };
  }

  // 7. Return/refund policy & support
  if (
    /\b(return policy|refund policy|shipping policy|delivery policy|exchange policy|warranty)\b/i.test(text) ||
    /(रिटर्न पॉलिसी|रिफंड पॉलिसी|शिपिंग)/.test(text)
  ) {
    return { intent: 'policy_info', language, text };
  }

  if (
    /\b(support|contact|customer care|helpdesk|email|phone number)\b/i.test(text) ||
    /(कस्टमर केयर|सपोर्ट|मदद|संपर्क)/.test(text)
  ) {
    return { intent: 'support_info', language, text };
  }

  // 8. Compare two products
  if (/\b(compare|comparison|tulna|difference between)\b/i.test(text) || /(तुलना|अंतर)/.test(text)) {
    return {
      intent: 'compare_products',
      language,
      text,
      compareTargets: extractCompareTargets(rawMessage),
      keywords: extractSearchKeywords(text),
      category,
    };
  }

  // 9. Stock check / Explain details
  if (
    /\b(in stock|available stock|is .* available|stock check|out of stock)\b/i.test(text) ||
    /(स्टॉक|उपलब्ध)/.test(text)
  ) {
    return {
      intent: 'check_stock',
      language,
      text,
      keywords: extractSearchKeywords(text),
      category,
    };
  }

  if (
    (!minPrice && !maxPrice && (/\b(price|cost|rate)\b/i.test(text) || /(कीमत|मूल्य|प्राइस)/.test(text))) ||
    /\b(explain|details|describe|ingredients|material|specifications|spec|tell me about)\b/i.test(text) ||
    /(विवरण|जानकारी|सामग्री)/.test(text)
  ) {
    return {
      intent: 'product_details',
      language,
      text,
      keywords: extractSearchKeywords(text),
      category,
    };
  }

  // 10. Greeting
  if (/^(hi|hello|hey|namaste|namaskar|hola|good morning|good evening|नमस्ते|हेलो)\b/i.test(text) && !category && !department && !maxPrice && !minPrice) {
    return { intent: 'greeting', language, text };
  }

  // 11. Default: product discovery / filtered search
  const keywords = extractSearchKeywords(text);
  return {
    intent: 'search_products',
    language,
    text,
    category,
    department,
    minPrice,
    maxPrice,
    keywords,
  };
}

module.exports = {
  CATEGORY_SYNONYMS,
  DEPARTMENT_SYNONYMS,
  detectEffectiveLanguage,
  extractPriceRange,
  parseVoiceIntent,
};
