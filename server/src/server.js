import http from 'http';
import mongoose from 'mongoose';
import { createApp } from './app.js';
import { connectDB } from './config/db.js';
import { env } from './config/env.js';
import { initSocketServer } from './realtime/index.js';
import { restoreActiveRoomTimers } from './services/playback.service.js';

async function bootstrap() {
  if (
    env.nodeEnv === 'production' &&
    env.jwtSecret === 'dev_insecure_jwt_secret_change_in_prod'
  ) {
    throw new Error('JWT_SECRET must be set in production');
  }

  await connectDB(env.mongoUri);
  const app = createApp();
  const server = http.createServer(app);
  const io = initSocketServer(server);
  app.set('io', io);

  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      console.error(
        `Port ${env.port} is already in use. Update PORT in server/.env or stop the conflicting process.`
      );
    } else {
      console.error('HTTP server error:', err);
    }
    process.exit(1);
  });

  server.listen(env.port, async () => {
    console.log(`PulseJam server listening on http://localhost:${env.port}`);
    await restoreActiveRoomTimers(io).catch((err) => {
      console.error('Failed to restore active playback timers:', err.message);
    });
  });

  const shutdown = async (signal) => {
    console.log(`Received ${signal}, shutting down gracefully...`);
    io.close();
    server.closeAllConnections?.();
    server.close(async () => {
      await mongoose.disconnect().catch(() => {});
      process.exit(0);
    });
  };
  process.once('SIGINT', () => shutdown('SIGINT'));
  process.once('SIGTERM', () => shutdown('SIGTERM'));
}

bootstrap().catch((err) => {
  console.error('Failed to start server:', err.message || err);
  process.exit(1);
});
