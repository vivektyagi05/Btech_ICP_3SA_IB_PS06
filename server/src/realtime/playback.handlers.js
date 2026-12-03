import { z } from 'zod';
import { Room } from '../models/Room.js';
import { applyPlaybackCommand } from '../services/playback.service.js';
import { findMember } from '../services/room.manager.js';
import { checkSocketRateLimit } from '../middlewares/rateLimit.js';
import { withRoomLock } from '../utils/roomLock.js';

const commandSchema = z.object({
  code: z.string().trim().min(4).max(12).toUpperCase(),
  action: z.enum(['PLAY', 'PAUSE', 'SEEK', 'SKIP']),
  positionMs: z.number().min(0).optional(),
  trackId: z.string().optional(),
});

export function registerPlaybackHandlers(io, socket) {
  socket.on('playback:command', async (payload, ack) => {
    if (!checkSocketRateLimit(socket, 'playback', 25, 10000)) {
      const err = { code: 'RATE_LIMITED', message: 'Too many playback commands. Slow down.' };
      socket.emit('error:event', err);
      if (typeof ack === 'function') ack({ ok: false, error: err });
      return;
    }

    const parsed = commandSchema.safeParse(payload);
    if (!parsed.success) {
      const err = { code: 'VALIDATION_ERROR', message: 'Invalid playback command payload' };
      socket.emit('error:event', err);
      if (typeof ack === 'function') ack({ ok: false, error: err });
      return;
    }

    const { code, action, positionMs, trackId } = parsed.data;
    try {
      await withRoomLock(code, async () => {
        const room = await Room.findOne({ code, status: 'ACTIVE' });
        if (!room) throw new Error('Room not found');
        const user = socket.data.user;
        const member = findMember(room, user.id);
        if (!member) throw new Error('Not a member of this room');

        await applyPlaybackCommand({
          room,
          memberRole: member.role,
          action,
          positionMs,
          trackId,
          userId: user._id,
          userName: user.name,
          io,
        });
      });

      if (typeof ack === 'function') ack({ ok: true });
    } catch (err) {
      const errPayload = {
        code: err.code || 'PLAYBACK_ERROR',
        message: err.message || 'Playback command failed',
      };
      socket.emit('error:event', errPayload);
      if (typeof ack === 'function') ack({ ok: false, error: errPayload });
    }
  });
}
