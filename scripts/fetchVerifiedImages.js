const fs = require('fs');
const path = require('path');

const OUTPUT_PATH = path.resolve(__dirname, '../src/seeds/verifiedProductImages.json');

const BLOCKED_TERMS = [
  'shutterstock',
  'istockphoto',
  'alamy',
  'dreamstime',
  'depositphotos',
  'gettyimages',
  '123rf',
  'vectorstock',
  'stereograph',
  'portrait',
  'painting',
  'museum',
  'mucha',
  'watanabe',
  'victim',
  'diploma',
  'dpla',
  '.svg',
  '.tif',
  '.ogg',
];

function isCleanUrl(url) {
  if (!url || typeof url !== 'string' || !url.startsWith('https://')) return false;
  const lower = url.toLowerCase();
  return !BLOCKED_TERMS.some((term) => lower.includes(term));
}

async function verifyImageUrl(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  try {
    let res = await fetch(url, {
      method: 'HEAD',
      redirect: 'follow',
      signal: controller.signal,
      headers: { 'User-Agent': 'AureliaCatalogVerifier/1.0' },
    });
    if (res.status === 405 || res.status === 403) {
      res = await fetch(url, {
        method: 'GET',
        redirect: 'follow',
        signal: controller.signal,
        headers: { 'User-Agent': 'AureliaCatalogVerifier/1.0', Range: 'bytes=0-1024' },
      });
    }
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    const ok = res.ok && contentType.startsWith('image/') && !contentType.includes('svg');
    return ok ? { url: res.url || url, contentType } : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchDummyJsonPools() {
  const res = await fetch('https://dummyjson.com/products?limit=200&skip=0');
  const data = await res.json();
  const byCategory = {};
  for (const p of data.products || []) {
    if (!byCategory[p.category]) byCategory[p.category] = [];
    for (const u of [p.thumbnail, ...(p.images || [])]) {
      if (isCleanUrl(u)) byCategory[p.category].push({ url: u, source: `dummyjson:${p.category}` });
    }
  }
  return byCategory;
}

async function fetchFakeStoreJewellery() {
  const res = await fetch('https://fakestoreapi.com/products/category/jewelery');
  const data = await res.json();
  return (data || []).map((x) => ({ title: x.title.toLowerCase(), url: x.image, source: 'fakestoreapi' })).filter((x) => isCleanUrl(x.url));
}

async function fetchMakeupApiByType(productType) {
  try {
    const res = await fetch(`https://makeup-api.herokuapp.com/api/v1/products.json?product_type=${encodeURIComponent(productType)}`);
    if (!res.ok) return [];
    const data = await res.json();
    const preferred = [];
    for (const item of data) {
      if (!isCleanUrl(item.image_link)) continue;
      const lower = item.image_link.toLowerCase();
      // Prioritize high-res studio product CDNs
      if (lower.includes('cdn.shopify.com') || lower.includes('rackcdn.com') || lower.includes('purpicks.com')) {
        preferred.push({ url: item.image_link, source: `makeup-api:${productType}` });
      }
      if (preferred.length >= 20) break;
    }
    return preferred;
  } catch {
    return [];
  }
}

async function fetchWikimediaCategory(catName, limit = 16) {
  const endpoint =
    `https://commons.wikimedia.org/w/api.php?action=query&generator=categorymembers` +
    `&gcmtitle=Category:${encodeURIComponent(catName)}&gcmtype=file&gcmlimit=${limit}` +
    `&prop=imageinfo&iiprop=url|mime|size&iiurlwidth=800&format=json`;
  try {
    const res = await fetch(endpoint, { headers: { 'User-Agent': 'AureliaCatalogVerifier/1.0' } });
    if (!res.ok) return [];
    const data = await res.json();
    return Object.values(data.query?.pages || {})
      .map((page) => {
        const info = page.imageinfo?.[0];
        if (!info) return null;
        return { url: info.thumburl || info.url, source: `wikimedia:${catName}` };
      })
      .filter((x) => x && isCleanUrl(x.url));
  } catch {
    return [];
  }
}

async function fetchWikimediaSearch(query, limit = 12) {
  const endpoint =
    `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6` +
    `&gsrsearch=${encodeURIComponent(`${query} -museum -painting -portrait filetype:bitmap`)}&gsrlimit=${limit}` +
    `&prop=imageinfo&iiprop=url|mime|size&iiurlwidth=800&format=json`;
  try {
    const res = await fetch(endpoint, { headers: { 'User-Agent': 'AureliaCatalogVerifier/1.0' } });
    if (!res.ok) return [];
    const data = await res.json();
    return Object.values(data.query?.pages || {})
      .map((page) => {
        const info = page.imageinfo?.[0];
        if (!info) return null;
        return { url: info.thumburl || info.url, source: 'wikimedia:search' };
      })
      .filter((x) => x && isCleanUrl(x.url));
  } catch {
    return [];
  }
}

async function verifyPool(candidates, maxCount = 12) {
  const deduped = [];
  const seen = new Set();
  for (const c of candidates) {
    if (!c || !c.url || seen.has(c.url)) continue;
    seen.add(c.url);
    deduped.push(c);
  }
  const verified = [];
  for (let i = 0; i < deduped.length && verified.length < maxCount; i += 6) {
    const batch = deduped.slice(i, i + 6);
    const results = await Promise.all(
      batch.map(async (item) => {
        const ok = await verifyImageUrl(item.url);
        return ok ? { url: ok.url, contentType: ok.contentType, source: item.source } : null;
      })
    );
    for (const hit of results) {
      if (hit && verified.length < maxCount) verified.push(hit);
    }
  }
  return verified;
}

async function run() {
  const [dj, fsJewel, lipsticks, lipLiners, foundations, eyeshadows, blushes, bronzers, wmRings, wmGoldRings, wmEar, wmNecklaces, wmChains, wmBracelets, wmWatches, wmHairClips] =
    await Promise.all([
      fetchDummyJsonPools(),
      fetchFakeStoreJewellery(),
      fetchMakeupApiByType('lipstick'),
      fetchMakeupApiByType('lip_liner'),
      fetchMakeupApiByType('foundation'),
      fetchMakeupApiByType('eyeshadow'),
      fetchMakeupApiByType('blush'),
      fetchMakeupApiByType('bronzer'),
      fetchWikimediaSearch('diamond gold ring white gold ring', 12),
      fetchWikimediaCategory('Gold_rings', 12),
      fetchWikimediaSearch('gold earrings crystal diamond drop', 12),
      fetchWikimediaSearch('gold pearl necklace pendant', 12),
      fetchWikimediaSearch('gold chain link necklace bracelet', 12),
      fetchWikimediaCategory('Gold_bracelets', 12),
      fetchWikimediaCategory('Wristwatches', 12),
      fetchWikimediaCategory('Hair_clips', 12),
    ]);

  const fsRings = fsJewel.filter((x) => x.title.includes('ring'));
  const fsBracelets = fsJewel.filter((x) => x.title.includes('bracelet'));
  const fsEarrings = fsJewel.filter((x) => x.title.includes('earring') || x.title.includes('gold'));

  const djJewel = dj['womens-jewellery'] || [];
  const djWatches = [...(dj['womens-watches'] || []), ...(dj['mens-watches'] || [])];
  const djBags = dj['womens-bags'] || [];
  const djSun = dj['sunglasses'] || [];
  const djSkin = dj['skin-care'] || [];
  const djFrag = dj['fragrances'] || [];
  const djBeauty = dj['beauty'] || [];

  const serumBottles = foundations.filter((x) => x.url.includes('rackcdn.com') || x.url.includes('purpicks.com'));
  const skinAndBottles = [...djSkin, ...serumBottles, ...djFrag];

  const categorySources = {
    'men-jewellery': [...(dj['mens-watches'] || []), ...fsBracelets, ...wmChains, ...wmGoldRings, ...djJewel],
    'women-jewellery': [...djJewel, ...wmNecklaces, ...wmRings, ...wmEar, ...fsJewel],
    'girls-jewellery': [...wmEar, ...djJewel, ...wmNecklaces, ...fsRings],
    'kids-jewellery': [...wmBracelets, ...djJewel, ...fsBracelets, ...wmEar],
    earrings: [...djJewel, ...wmEar, ...fsEarrings],
    necklaces: [...wmNecklaces, ...wmChains, ...fsJewel, ...djJewel],
    rings: [...wmRings, ...wmGoldRings, ...fsRings, ...djJewel],
    bracelets: [...fsBracelets, ...wmBracelets, ...wmChains, ...djJewel],
    bangles: [...wmBracelets, ...wmGoldRings, ...fsBracelets, ...djJewel],
    pendants: [...wmNecklaces, ...djJewel, ...fsJewel],
    chains: [...wmChains, ...wmNecklaces, ...fsBracelets, ...djJewel],
    anklets: [...wmChains, ...wmBracelets, ...djJewel, ...fsBracelets],
    watches: [...djWatches, ...wmWatches],
    bags: [...djBags],
    wallets: [...djBags.slice().reverse(), ...(dj['mens-watches'] || [])],
    sunglasses: [...djSun],
    'hair-accessories': [...wmHairClips, ...djBags, ...djJewel],
    'fashion-accessories': [...djSun, ...djBags, ...wmHairClips],
    skincare: [...djSkin, ...serumBottles, ...djFrag],
    'face-wash': [...djSkin, ...djFrag, ...serumBottles],
    'face-cream': [...djSkin, ...serumBottles, ...djFrag],
    moisturizers: [...djSkin, ...serumBottles, ...djFrag],
    serums: [...serumBottles, ...djFrag, ...djSkin],
    sunscreen: [...djSkin, ...serumBottles, ...djFrag],
    cleansers: [...djSkin, ...djFrag, ...serumBottles],
    toners: [...djFrag, ...djSkin, ...serumBottles],
    makeup: [...eyeshadows, ...blushes, ...bronzers, ...djBeauty, ...foundations],
    'lip-care': [...lipsticks, ...lipLiners, ...djBeauty],
    'body-care': [...djFrag, ...djSkin, ...skinAndBottles],
    'hair-care': [...djFrag, ...djSkin, ...serumBottles],
  };

  const finalCatalog = {};
  for (const [slug, candidates] of Object.entries(categorySources)) {
    const verified = await verifyPool(candidates, 12);
    finalCatalog[slug] = verified;
    console.log(`[${slug}] candidates=${candidates.length} verified=${verified.length}`);
  }

  fs.mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true });
  fs.writeFileSync(OUTPUT_PATH, JSON.stringify(finalCatalog, null, 2));
  console.log(`Updated category-matched verified image catalog -> ${OUTPUT_PATH}`);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
