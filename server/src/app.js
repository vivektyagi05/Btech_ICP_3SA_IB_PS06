import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { env, getAllowedOrigins } from './config/env.js';
import { apiLimiter } from './middlewares/rateLimit.js';
import { errorHandler, notFoundHandler } from './middlewares/errorHandler.js';
import authRoutes from './routes/auth.routes.js';
import roomRoutes from './routes/room.routes.js';
import trackRoutes from './routes/track.routes.js';
import userRoutes from './routes/user.routes.js';
import adminRoutes from './routes/admin.routes.js';

export function createApp() {
  const app = express();
  const allowedOrigins = getAllowedOrigins();

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    })
  );

  app.use(
    cors({
      origin: (origin, cb) => {
        if (!origin || env.clientUrl === '*') return cb(null, true);
        return cb(
          null,
          allowedOrigins.has(origin) ||
            origin.endsWith('.vercel.app') ||
            origin.endsWith('.netlify.app')
        );
      },
      credentials: true,
    })
  );

  app.use(express.json({ limit: '1mb' }));
  app.use('/api/v1', apiLimiter);

  app.get('/api/v1/health', (_req, res) => {
    res.json({ success: true, data: { status: 'ok', serverNow: Date.now() } });
  });

  app.use('/api/v1/auth', authRoutes);
  app.use('/api/v1/rooms', roomRoutes);
  app.use('/api/v1/tracks', trackRoutes);
  app.use('/api/v1/users', userRoutes);
  app.use('/api/v1/admin', adminRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
