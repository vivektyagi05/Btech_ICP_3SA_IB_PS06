import { AppError, sendError } from '../utils/apiResponse.js';
import { env } from '../config/env.js';

export function notFoundHandler(req, res) {
  return sendError(res, 404, 'NOT_FOUND', `Route ${req.method} ${req.originalUrl} not found`);
}

export function errorHandler(err, req, res, _next) {
  if (err instanceof AppError) {
    return sendError(res, err.status, err.code, err.message, err.details);
  }

  if (err?.code === 11000) {
    const field = Object.keys(err.keyPattern || {})[0] || 'field';
    return sendError(res, 409, 'CONFLICT', `A record with this ${field} already exists`);
  }

  if (err?.name === 'ValidationError') {
    const details = Object.values(err.errors || {}).map((e) => ({
      path: e.path,
      message: e.message,
    }));
    return sendError(res, 400, 'VALIDATION_ERROR', 'Database validation failed', details);
  }

  if (err?.name === 'MulterError') {
    return sendError(res, 400, 'UPLOAD_ERROR', err.message);
  }

  if (env.nodeEnv !== 'test') {
    console.error('[ServerError]', err?.message || err);
  }

  return sendError(res, 500, 'INTERNAL_ERROR', 'An unexpected server error occurred');
}
