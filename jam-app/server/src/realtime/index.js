import { Server } from 'socket.io';
import { env, getAllowedOrigins } from '../config/env.js';
import { resolveUserFromToken } from '../middlewares/auth.js';
import { registerRoomHandlers } from './room.handlers.js';
import { registerPlaybackHandlers } from './playback.handlers.js';
import { registerQueueHandlers } from './queue.handlers.js';
import { registerChatHandlers } from './chat.handlers.js';

export function initSocketServer(httpServer) {
  const allowedOrigins = getAllowedOrigins();
  const io = new Server(httpServer, {
    cors: {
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
    },
  });

  // Per-room client drift telemetry map for host diagnostics
  const roomDriftsMap = new Map();

  // Authenticate every Socket.io handshake via JWT
  io.use(async (socket, next) => {
    try {
      const token =
        socket.handshake.auth?.token ||
        (socket.handshake.headers?.authorization || '').replace(/^Bearer\s+/i, '');
      if (!token) {
        return next(new Error('Authentication required for real-time connection'));
      }
      const user = await resolveUserFromToken(token);
      if (!user) return next(new Error('Invalid token'));
      socket.data.user = user;
      return next();
    } catch (err) {
      return next(new Error(err.message || 'Socket authentication failed'));
    }
  });

  io.on('connection', (socket) => {
    registerRoomHandlers(io, socket, roomDriftsMap);
    registerPlaybackHandlers(io, socket);
    registerQueueHandlers(io, socket);
    registerChatHandlers(io, socket, roomDriftsMap);
  });

  return io;
}
