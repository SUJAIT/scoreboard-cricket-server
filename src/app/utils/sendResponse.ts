import { Response } from 'express';

type Payload<T> = {
  statusCode?: number;
  message?: string;
  data?: T;
  meta?: Record<string, unknown>;
};

const sendResponse = <T>(res: Response, { statusCode = 200, message = 'OK', data, meta }: Payload<T>) => {
  res.status(statusCode).json({ success: true, message, data: data ?? null, ...(meta ? { meta } : {}) });
};

export default sendResponse;
