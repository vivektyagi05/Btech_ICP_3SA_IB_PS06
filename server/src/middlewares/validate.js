import { AppError } from '../utils/apiResponse.js';

export function validateBody(schema) {
  return (req, res, next) => {
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      const details = parsed.error.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      }));
      return next(new AppError(400, 'VALIDATION_ERROR', details[0]?.message || 'Validation failed', details));
    }
    req.body = parsed.data;
    return next();
  };
}
