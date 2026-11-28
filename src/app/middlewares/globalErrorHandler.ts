import { ErrorRequestHandler } from 'express';
import { ZodError } from 'zod';
import mongoose from 'mongoose';
import { AppError } from '../errors/AppError';
import config from '../config';

const globalErrorHandler: ErrorRequestHandler = (err, _req, res, next) => {
  if (res.headersSent) return next(err);

  let statusCode = 500;
  let message = 'Something went wrong';
  let code: string | undefined;
  let details: unknown;

  if (err instanceof AppError) {
    statusCode = err.statusCode;
    message = err.message;
    code = err.code;
  } else if (err instanceof ZodError) {
    statusCode = 400;
    const first = err.issues[0];
    message = first ? `${first.path.slice(1).join('.') || 'request'}: ${first.message}` : 'Invalid request';
    code = 'VALIDATION_ERROR';
    details = err.issues.map((i) => ({ path: i.path.slice(1).join('.'), message: i.message }));
  } else if (err instanceof mongoose.Error.CastError) {
    statusCode = 400;
    message = `Invalid ${err.path}`;
  } else if (err instanceof mongoose.Error.ValidationError) {
    statusCode = 400;
    message = Object.values(err.errors)[0]?.message || 'Validation failed';
  } else if (err && typeof err === 'object' && (err as { code?: number }).code === 11000) {
    statusCode = 409;
    message = 'This record already exists or the request was repeated';
    code = 'DUPLICATE';
  }

  if (statusCode === 500) console.error(err);

  res.status(statusCode).json({
    success: false,
    message,
    code,
    details,
    ...(config.node_env === 'development' && statusCode === 500 ? { stack: err?.stack } : {}),
  });
};

export default globalErrorHandler;
