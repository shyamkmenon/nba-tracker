import { ZodError } from 'zod';

/** Wraps an async route so errors go to the error handler. */
export const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

/** Checks req.body (or query) against a zod schema and replaces it with the clean value. */
export const validate = (schema, where = 'body') => (req, _res, next) => {
  try {
    req[where] = schema.parse(req[where]);
    next();
  } catch (err) {
    next(err);
  }
};

export function notFound(_req, res) {
  res.status(404).json({ error: 'Not found.' });
}

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, _req, res, _next) {
  if (err instanceof ZodError) {
    return res.status(400).json({ error: 'Some fields are not valid.', details: err.issues.map((i) => ({ field: i.path.join('.'), message: i.message })) });
  }
  if (err?.code === 11000) {
    return res.status(409).json({ error: 'This record already exists.', fields: Object.keys(err.keyValue || {}) });
  }
  if (err?.name === 'CastError') return res.status(400).json({ error: `Invalid ${err.path}.` });
  if (err?.name === 'MulterError') return res.status(400).json({ error: err.message });
  if (err?.status) return res.status(err.status).json({ error: err.message });
  console.error(err);
  return res.status(500).json({ error: 'Something went wrong on the server.' });
}

/** Throw this from a route to send a clean error: throw httpError(404, 'Task not found') */
export function httpError(status, message) {
  const e = new Error(message);
  e.status = status;
  return e;
}
