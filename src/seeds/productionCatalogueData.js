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
        ? 'Massage onto damp skin in gentle circular motions for 30–45 seconds, then rinse thoroughly with lukewarm water.'
        : def.code === 'SUN'
          ? 'Apply generously as the final morning skincare step 15 minutes before sun exposure. Reapply every 2–3 hours.'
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
  for (let offset = 0; offset < 3; offset += 1) {
    const pick = pool[(index * 2 + offset) % pool.length];
    chosen.push(pick.url);
  }
  return chosen;
}

function generateProductionCatalogue() {
  const products = [];
  const usedSlugs = new Set();
  const usedSkus = new Set();

  for (const [categorySlug, def] of Object.entries(ALL_CATEGORY_DEFS)) {
    def.items.forEach((item, index) => {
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
        const vStock = vIdx === 0 ? Math.ceil(stockQuantity * v.stockRatio) : Math.max(1, stockQuantity - Math.ceil(stockQuantity * copy.variants[0].stockRatio));
        return {
          variantName: v.variantName,
          sku: `${sku}-${v.suffix}`,
          price: Number(price),
          salePrice: salePrice !== null && salePrice !== undefined ? Number(salePrice) : null,
          stockQuantity: vStock,
          isActive: true,
        };
      });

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
          index < 4 ? 'featured' : 'signature',
        ],
        isFeatured: index % 5 === 0,
        isBestSeller: index % 5 === 1,
        isNewArrival: index % 4 === 0,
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
  PARENT_CATEGORY_SLUGS,
  generateProductionCatalogue,
};
