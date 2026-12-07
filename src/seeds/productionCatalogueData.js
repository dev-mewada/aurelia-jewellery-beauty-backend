const verifiedImages = require('./verifiedProductImages.json');
const { JEWELLERY_CATEGORY_DEFS } = require('./catalogueDefinitionsJewellery');
const { ACCESSORIES_CATEGORY_DEFS } = require('./catalogueDefinitionsAccessories');
const { BEAUTY_CATEGORY_DEFS } = require('./catalogueDefinitionsBeauty');

const ALL_CATEGORY_DEFS = {
  ...JEWELLERY_CATEGORY_DEFS,
  ...ACCESSORIES_CATEGORY_DEFS,
  ...BEAUTY_CATEGORY_DEFS,
};

const PARENT_CATEGORY_SLUGS = ['jewellery', 'accessories', 'beauty'];

// Curated 50-product distribution (22 Jewellery + 10 Accessories + 18 Beauty = 50 total)
const CURATED_50_COUNTS = {
  // Jewellery (22)
  'men-jewellery': 1,
  'women-jewellery': 1,
  'girls-jewellery': 1,
  'kids-jewellery': 1,
  earrings: 3,
  necklaces: 3,
  rings: 2,
  bracelets: 2,
  bangles: 2,
  pendants: 2,
  chains: 1,
  anklets: 1,
  watches: 2,

  // Accessories (10)
  bags: 3,
  wallets: 2,
  sunglasses: 2,
  'hair-accessories': 2,
  'fashion-accessories': 1,

  // Beauty (18)
  skincare: 2,
  'face-wash': 2,
  'face-cream': 2,
  moisturizers: 2,
  serums: 2,
  sunscreen: 2,
  cleansers: 1,
  toners: 1,
  makeup: 1,
  'lip-care': 1,
  'body-care': 1,
  'hair-care': 1,
};

const EXPECTED_CATALOGUE_TOTAL = Object.values(CURATED_50_COUNTS).reduce((sum, n) => sum + n, 0);

function slugify(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function buildDescription(item, def) {
  const [name, accent, , , materialOrTexture, sizeOrVol, weightOrSkin, color] = item;
  if (def.department === 'jewellery') {
    return {
      shortDescription: `${name} crafted in ${materialOrTexture} featuring ${accent.toLowerCase()} in ${color.toLowerCase()}.`,
      description: `Designed by ${def.defaultBrand} for enduring everyday luxury, the ${name} pairs sculpted proportions with ${accent.toLowerCase()}. Crafted in ${materialOrTexture} (${sizeOrVol}, ${weightOrSkin}) with a smooth nickel-free finish for tarnish resistance and comfortable all-day wear.`,
      usageInstructions: 'Store flat in your velvet-lined Aurelia pouch away from direct moisture, perfume sprays, and harsh abrasives. Polish gently with a soft dry microfiber cloth.',
      ingredients: null,
      skinType: null,
      material: materialOrTexture,
      weight: weightOrSkin,
      attributes: {
        collection: def.categoryLabel,
        finish: color,
        crafting: accent,
        hypoallergenic: true,
        nickelFree: true,
      },
      variants: [
        { variantName: `${color} / ${sizeOrVol}`, suffix: 'V1', stockRatio: 0.6 },
        { variantName: `${color} / Gift Box Edition`, suffix: 'V2', stockRatio: 0.4 },
      ],
    };
  }

  if (def.department === 'accessories') {
    return {
      shortDescription: `${name} in ${materialOrTexture} (${color}) finished with ${accent.toLowerCase()}.`,
      description: `An editorial staple from ${def.defaultBrand}, the ${name} is tailored from ${materialOrTexture} and detailed with ${accent.toLowerCase()}. Engineered in balanced ${sizeOrVol} proportions (${weightOrSkin}) to transition effortlessly from sunlit daytime styling to evening occasions.`,
      usageInstructions: 'Keep inside the included breathable dust bag when not in use. Spot-clean gently with a soft dry or lightly damp lint-free cloth.',
      ingredients: null,
      skinType: null,
      material: materialOrTexture,
      weight: weightOrSkin,
      attributes: {
        collection: def.categoryLabel,
        craftDetail: accent,
        finish: color,
        dimensions: sizeOrVol,
      },
      variants: [
        { variantName: `${color} / Classic`, suffix: 'V1', stockRatio: 0.65 },
        { variantName: `${color} / Atelier Edition`, suffix: 'V2', stockRatio: 0.35 },
      ],
    };
  }

  return {
    shortDescription: `${name} powered by ${accent} for ${weightOrSkin.toLowerCase()} skin (${sizeOrVol}).`,
    description: `Formulated by ${def.defaultBrand}, the ${name} delivers a ${materialOrTexture.toLowerCase()} ritual enriched with ${accent}. Dermatologist-tested, cruelty-free, and balanced for ${weightOrSkin.toLowerCase()} profiles in a ${sizeOrVol} vessel to restore visible comfort and radiance.`,
    usageInstructions:
      def.code === 'CLN' || def.code === 'FWS'
        ? 'Massage onto damp skin in gentle circular motions for 30-45 seconds, then rinse thoroughly with lukewarm water.'
        : def.code === 'SUN'
          ? 'Apply generously as the final morning skincare step 15 minutes before sun exposure. Reapply every 2-3 hours.'
          : 'Apply an even amount onto clean skin morning and evening, pressing gently until fully absorbed.',
    ingredients: `${accent}, Glycerin, Squalane, Panthenol, Tocopherol (Vitamin E), Butylene Glycol, Aqua.`,
    skinType: weightOrSkin,
    material: materialOrTexture,
    weight: sizeOrVol,
    attributes: {
      collection: def.categoryLabel,
      keyActives: accent,
      texture: materialOrTexture,
      volume: sizeOrVol,
      dermatologistTested: true,
      crueltyFree: true,
    },
    variants: [
      { variantName: `${sizeOrVol} Standard`, suffix: 'V1', stockRatio: 0.65 },
      { variantName: `${sizeOrVol} Deluxe Refill`, suffix: 'V2', stockRatio: 0.35 },
    ],
  };
}

function getCategoryImages(slug, index) {
  const pool = verifiedImages[slug] || [];
  if (!pool.length) {
    throw new Error(`No verified images available for category "${slug}"`);
  }
  const chosen = [];
  const count = Math.min(3, pool.length);
  for (let offset = 0; offset < count; offset += 1) {
    const pick = pool[(index * 2 + offset) % pool.length];
    if (!chosen.includes(pick.url)) {
      chosen.push(pick.url);
    }
  }
  while (chosen.length < 3) {
    chosen.push(pool[chosen.length % pool.length].url);
  }
  return chosen;
}

function generateProductionCatalogue() {
  const products = [];
  const usedSlugs = new Set();
  const usedSkus = new Set();

  for (const [categorySlug, targetCount] of Object.entries(CURATED_50_COUNTS)) {
    const def = ALL_CATEGORY_DEFS[categorySlug];
    if (!def) {
      throw new Error(`Missing category definition for "${categorySlug}"`);
    }
    const slice = def.items.slice(0, targetCount);
    if (slice.length !== targetCount) {
      throw new Error(`Category "${categorySlug}" has ${slice.length} items, expected ${targetCount}`);
    }

    slice.forEach((item, index) => {
      const [rawName, _accent, price, salePrice, , sizeOrVol, , color] = item;
      const numStr = String(index + 1).padStart(3, '0');
      const sku = `AUR-${def.code}-${numStr}`;
      const baseSlug = slugify(`${categorySlug}-${rawName}`);
      const slug = usedSlugs.has(baseSlug) ? `${baseSlug}-${numStr}` : baseSlug;

      if (usedSlugs.has(slug)) {
        throw new Error(`Duplicate product slug generated: ${slug}`);
      }
      if (usedSkus.has(sku)) {
        throw new Error(`Duplicate product SKU generated: ${sku}`);
      }
      usedSlugs.add(slug);
      usedSkus.add(sku);

      const copy = buildDescription(item, def);
      const stockQuantity = 14 + ((index * 7 + def.code.charCodeAt(0)) % 42);
      const imageUrls = getCategoryImages(categorySlug, index);

      const variants = copy.variants.map((v, vIdx) => {
        const firstStock = Math.ceil(stockQuantity * copy.variants[0].stockRatio);
        const vStock = vIdx === 0 ? firstStock : Math.max(1, stockQuantity - firstStock);
        return {
          variantName: v.variantName,
          sku: `${sku}-${v.suffix}`,
          price: Number(price),
          salePrice: salePrice !== null && salePrice !== undefined ? Number(salePrice) : null,
          stockQuantity: vStock,
          isActive: true,
        };
      });

      const globalIdx = products.length;
      products.push({
        categorySlug,
        parentSlug: def.parentSlug,
        department: def.department,
        name: rawName,
        slug,
        sku,
        brand: def.defaultBrand,
        shortDescription: copy.shortDescription,
        description: copy.description,
        price: Number(price),
        salePrice: salePrice !== null && salePrice !== undefined ? Number(salePrice) : null,
        stockQuantity,
        attributes: copy.attributes,
        color,
        size: sizeOrVol,
        material: copy.material,
        weight: copy.weight,
        skinType: copy.skinType,
        ingredients: copy.ingredients,
        usageInstructions: copy.usageInstructions,
        tags: [
          def.department,
          categorySlug,
          slugify(color),
          def.categoryLabel.toLowerCase(),
          globalIdx < 12 ? 'featured' : 'signature',
        ],
        isFeatured: globalIdx % 4 === 0,
        isBestSeller: globalIdx % 5 === 1,
        isNewArrival: globalIdx % 3 === 0,
        isActive: true,
        seoTitle: `${rawName} | ${def.categoryLabel} | AURELIA & CO.`,
        seoDescription: copy.shortDescription.slice(0, 155),
        images: imageUrls.map((url, imgIdx) => ({
          imageUrl: url,
          altText: `${rawName} — ${def.categoryLabel} view ${imgIdx + 1}`,
          isPrimary: imgIdx === 0,
          sortOrder: imgIdx,
        })),
        variants,
      });
    });
  }

  return products;
}

module.exports = {
  ALL_CATEGORY_DEFS,
  CURATED_50_COUNTS,
  EXPECTED_CATALOGUE_TOTAL,
  PARENT_CATEGORY_SLUGS,
  generateProductionCatalogue,
};
