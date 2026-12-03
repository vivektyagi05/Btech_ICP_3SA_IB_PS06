/**
 * Standard JSON API response helpers matching PS06 Section 10.
 */
export function sendSuccess(res, data = {}, message = undefined, status = 200) {
  const payload = { success: true, data };
  if (message) payload.message = message;
  return res.status(status).json(payload);
}

export function sendError(res, status, code, message, details = undefined) {
  const error = { code, message };
  if (details !== undefined) error.details = details;
  return res.status(status).json({ success: false, error });
}

export class AppError extends Error {
  constructor(status, code, message, details = undefined) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

/**
 * Wraps async route handlers so rejected promises reach Express error middleware.
 */
export function asyncHandler(fn) {
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
}

/**
 * Parses ?page=1&limit=20&sort=-createdAt&search= consistently across list routes.
 */
export function parseListQuery(query) {
  const page = Math.max(1, Number.parseInt(query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(query.limit, 10) || 20));
  const sort = typeof query.sort === 'string' && query.sort.trim() ? query.sort.trim() : '-createdAt';
  const search = typeof query.search === 'string' ? query.search.trim() : '';
  return { page, limit, skip: (page - 1) * limit, sort, search };
}

export function escapeRegex(value) {
  return String(value || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
