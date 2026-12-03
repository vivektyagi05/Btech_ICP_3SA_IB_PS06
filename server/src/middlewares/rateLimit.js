import rateLimit from 'express-rate-limit';

export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 40,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: {
      code: 'RATE_LIMITED',
      message: 'Too many authentication attempts. Please wait a few minutes.',
    },
  },
});

export const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 240,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: {
      code: 'RATE_LIMITED',
      message: 'Too many requests. Please slow down.',
    },
  },
});

/**
 * In-memory per-socket sliding window rate limiter for DJ commands, chat, and reactions.
 */
export function checkSocketRateLimit(socket, bucketKey, maxEvents, windowMs) {
  if (!socket.data.rateBuckets) {
    socket.data.rateBuckets = new Map();
  }
  const now = Date.now();
  const timestamps = (socket.data.rateBuckets.get(bucketKey) || []).filter(
    (ts) => now - ts < windowMs
  );
  if (timestamps.length >= maxEvents) {
    return false;
  }
  timestamps.push(now);
  socket.data.rateBuckets.set(bucketKey, timestamps);
  return true;
}
