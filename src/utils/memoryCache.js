const env = require('../config/env');

const store = new Map();
const inFlight = new Map();
let testCacheEnabled = false;

const DEFAULT_MAX_ENTRIES = 300;

function isCacheActive() {
  if (env.isTest && !testCacheEnabled) return false;
  return true;
}

function setEnabledInTest(enabled) {
  testCacheEnabled = Boolean(enabled);
  if (!testCacheEnabled) clear();
}

function buildKey(namespace, params = {}) {
  if (!params || typeof params !== 'object') {
    return `${namespace}:${String(params || '')}`;
  }
  const normalized = Object.keys(params)
    .sort()
    .reduce((acc, k) => {
      const val = params[k];
      if (val !== undefined && val !== null && val !== '') {
        acc[k] = val;
      }
      return acc;
    }, {});
  return `${namespace}:${JSON.stringify(normalized)}`;
}

function get(key) {
  if (!isCacheActive()) return undefined;
  const entry = store.get(key);
  if (!entry) return undefined;
  if (Date.now() > entry.expiresAt) {
    store.delete(key);
    return undefined;
  }
  return entry.value;
}

function set(key, value, ttlMs = 60_000) {
  if (!isCacheActive() || ttlMs <= 0) return value;
  if (store.size >= DEFAULT_MAX_ENTRIES && !store.has(key)) {
    const oldestKey = store.keys().next().value;
    if (oldestKey !== undefined) store.delete(oldestKey);
  }
  store.set(key, {
    value,
    expiresAt: Date.now() + ttlMs,
  });
  return value;
}

async function getOrSet(key, ttlMs, loader) {
  if (!isCacheActive()) return loader();

  const hit = get(key);
  if (hit !== undefined) return hit;

  if (inFlight.has(key)) {
    return inFlight.get(key);
  }

  const pending = Promise.resolve()
    .then(() => loader())
    .then((result) => {
      set(key, result, ttlMs);
      return result;
    })
    .finally(() => {
      inFlight.delete(key);
    });

  inFlight.set(key, pending);
  return pending;
}

function invalidatePrefix(prefix) {
  for (const key of store.keys()) {
    if (key.startsWith(prefix)) {
      store.delete(key);
    }
  }
}

function invalidateCatalog() {
  [
    'categories:',
    'products:',
    'product-detail:',
    'suggestions:',
    'banners:',
    'recommendations:',
    'home:',
  ].forEach(invalidatePrefix);
}

function clear() {
  store.clear();
  inFlight.clear();
}

function stats() {
  return {
    entries: store.size,
    inFlight: inFlight.size,
    active: isCacheActive(),
  };
}

module.exports = {
  buildKey,
  get,
  set,
  getOrSet,
  invalidatePrefix,
  invalidateCatalog,
  clear,
  stats,
  setEnabledInTest,
};
