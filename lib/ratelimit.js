// In-memory sliding-window limiter: at most `max` hits per key per `windowMs`.
export function rateLimiter({ max, windowMs }) {
  const hits = new Map();
  setInterval(() => {
    const cutoff = Date.now() - windowMs;
    for (const [k, list] of hits) {
      const kept = list.filter(t => t > cutoff);
      kept.length ? hits.set(k, kept) : hits.delete(k);
    }
  }, windowMs).unref();
  return key => {
    const now = Date.now();
    const list = (hits.get(key) || []).filter(t => t > now - windowMs);
    if (list.length >= max) { hits.set(key, list); return false; }
    list.push(now); hits.set(key, list); return true;
  };
}
