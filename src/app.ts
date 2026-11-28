import cors from 'cors';
import express, { Request, Response } from 'express';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import config from './app/config';
import globalErrorHandler from './app/middlewares/globalErrorHandler';
import notFound from './app/middlewares/notFound';
import routes from './app/routes';

const app = express();

app.set('trust proxy', 1); // behind Render / Railway / Nginx
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(
  cors({
    origin: config.cors_origins.includes('*') ? true : config.cors_origins,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  }),
);
app.use(express.json({ limit: '100kb' }));

// health check
app.get('/', (_req: Request, res: Response) => {
  res.send({ status: true, app: 'Fajr United Score Board', message: `The server is running on port ${config.port}` });
});

// generous limit: many phones can share one ground wifi / mobile IP
app.use(
  '/api/v1',
  rateLimit({ windowMs: 60_000, limit: 600, standardHeaders: true, legacyHeaders: false }),
  routes,
);

app.use(notFound);
app.use(globalErrorHandler);

export default app;
