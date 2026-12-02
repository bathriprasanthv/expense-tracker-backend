/**
 * Lightweight in-memory sliding-window rate limiter middleware.
 * Avoids external dependencies while protecting auth and AI endpoints.
 */
function createRateLimiter({ windowMs = 15 * 60 * 1000, max = 60, message = 'Too many requests. Please try again later.' } = {}) {
  const hits = new Map();

  // Periodic cleanup of expired entries
  const timer = setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of hits.entries()) {
      if (now - entry.start > windowMs) {
        hits.delete(key);
      }
    }
  }, Math.min(windowMs, 5 * 60 * 1000));
  if (timer.unref) timer.unref();

  return (req, res, next) => {
    const ip = req.ip || req.headers['x-forwarded-for'] || 'unknown';
    const key = `${ip}:${req.baseUrl}${req.path}`;
    const now = Date.now();
    const entry = hits.get(key);

    if (!entry || now - entry.start > windowMs) {
      hits.set(key, { count: 1, start: now });
      return next();
    }

    entry.count += 1;
    if (entry.count > max) {
      return res.status(429).json({ success: false, message });
    }
    return next();
  };
}

module.exports = { createRateLimiter };
