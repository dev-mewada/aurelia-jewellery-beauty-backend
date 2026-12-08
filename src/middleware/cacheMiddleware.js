function cachePublic(maxAgeSeconds = 60, swrSeconds = 120) {
  return (_req, res, next) => {
    res.set(
      'Cache-Control',
      `public, max-age=${Number(maxAgeSeconds)}, stale-while-revalidate=${Number(swrSeconds)}`
    );
    next();
  };
}

function noStorePrivate(_req, res, next) {
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  next();
}

module.exports = {
  cachePublic,
  noStorePrivate,
};
