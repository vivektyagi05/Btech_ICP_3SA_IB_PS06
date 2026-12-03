import { z } from 'zod';
import { Room } from '../models/Room.js';
import { Message } from '../models/Message.js';
import { findMember } from '../services/room.manager.js';
import { checkSocketRateLimit } from '../middlewares/rateLimit.js';
import { sanitizeChatText } from '../utils/profanity.js';

const chatSchema = z.object({
  code: z.string().trim().min(4).max(12).toUpperCase(),
  text: z.string().trim().min(1).max(500),
});

const reactionSchema = z.object({
  code: z.string().trim().min(4).max(12).toUpperCase(),
  emoji: z.string().trim().min(1).max(16),
});

const typingSchema = z.object({
  code: z.string().trim().min(4).max(12).toUpperCase(),
  isTyping: z.boolean(),
});

const driftSchema = z.object({
  code: z.string().trim().min(4).max(12).toUpperCase(),
  driftMs: z.number().finite().min(-600000).max(600000),
  offsetMs: z.number().finite().optional(),
});

const ALLOWED_EMOJIS = new Set(['🔥', '❤️', '🎧', '🎶', '👏', '🙌', '🕺', '⚡', '💜', '✨']);

export function registerChatHandlers(io, socket, roomDriftsMap) {
  socket.on('chat:message', async (payload, ack) => {
    if (!checkSocketRateLimit(socket, 'chat', 6, 5000)) {
      const err = { code: 'RATE_LIMITED', message: 'Sending messages too fast' };
      socket.emit('error:event', err);
      if (typeof ack === 'function') ack({ ok: false, error: err });
      return;
    }

    const parsed = chatSchema.safeParse(payload);
    if (!parsed.success) return;

    const { code, text } = parsed.data;
    const room = await Room.findOne({ code, status: 'ACTIVE' }).lean();
    if (!room) return;

    const user = socket.data.user;
    const member = findMember(room, user.id);
    if (!member) return;
    if (member.isMuted) {
      const err = { code: 'MUTED', message: 'You have been muted by the Host' };
      socket.emit('error:event', err);
      if (typeof ack === 'function') ack({ ok: false, error: err });
      return;
    }

    const cleanText = sanitizeChatText(text);
    if (!cleanText) return;

    const msg = await Message.create({
      roomId: room._id,
      userId: user._id,
      senderName: user.name,
      senderRole: member.role,
      text: cleanText,
      at: new Date(),
    });

    io.to(code).emit('chat:message', {
      _id: String(msg._id),
      userId: String(msg.userId),
      senderName: msg.senderName,
      senderRole: msg.senderRole,
      text: msg.text,
      at: msg.at,
    });
    if (typeof ack === 'function') ack({ ok: true });
  });

  socket.on('chat:typing', (payload) => {
    const parsed = typingSchema.safeParse(payload);
    if (!parsed.success) return;
    const { code, isTyping } = parsed.data;
    if (!socket.rooms.has(code)) return;
    const user = socket.data.user;
    socket.to(code).emit('chat:typing', {
      userId: user.id,
      name: user.name,
      isTyping,
    });
  });

  socket.on('reaction', async (payload) => {
    if (!checkSocketRateLimit(socket, 'reaction', 8, 3000)) return;
    const parsed = reactionSchema.safeParse(payload);
    if (!parsed.success) return;
    const { code, emoji } = parsed.data;
    if (!socket.rooms.has(code)) return;
    if (!ALLOWED_EMOJIS.has(emoji)) return;

    const user = socket.data.user;
    io.to(code).emit('reaction', {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      userId: user.id,
      senderName: user.name,
      emoji,
      at: Date.now(),
    });
  });

  socket.on('client:drift', (payload) => {
    const parsed = driftSchema.safeParse(payload);
    if (!parsed.success) return;
    const { code, driftMs, offsetMs } = parsed.data;
    if (!socket.rooms.has(code)) return;
    const user = socket.data.user;

    if (!roomDriftsMap.has(code)) {
      roomDriftsMap.set(code, new Map());
    }
    const roomDrifts = roomDriftsMap.get(code);
    roomDrifts.set(user.id, {
      userId: user.id,
      name: user.name,
      driftMs: Math.round(driftMs),
      offsetMs: offsetMs !== undefined ? Math.round(offsetMs) : null,
      updatedAt: Date.now(),
    });
    io.to(code).emit('room:diagnostics', Array.from(roomDrifts.values()));
  });
}
