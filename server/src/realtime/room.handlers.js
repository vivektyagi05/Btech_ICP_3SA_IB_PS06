import { z } from 'zod';
import mongoose from 'mongoose';
import { Room } from '../models/Room.js';
import {
  buildRoomSnapshot,
  findMember,
  joinRoomMember,
  leaveRoomMember,
} from '../services/room.manager.js';
import { scheduleTrackEndTimer } from '../services/playback.service.js';
import { withRoomLock } from '../utils/roomLock.js';

const joinSchema = z.object({
  code: z.string().trim().min(4).max(12).toUpperCase(),
});

export function registerRoomHandlers(io, socket, roomDriftsMap) {
  // Time synchronization: client sends { t0 }, server echoes { t0, serverNow }
  socket.on('time:ping', (payload, ack) => {
    const t0 = typeof payload?.t0 === 'number' ? payload.t0 : Date.now();
    const resPayload = { t0, serverNow: Date.now() };
    socket.emit('time:pong', resPayload);
    if (typeof ack === 'function') ack(resPayload);
  });

  socket.on('room:join', async (payload, ack) => {
    const parsed = joinSchema.safeParse(payload);
    if (!parsed.success) {
      const err = { code: 'VALIDATION_ERROR', message: 'Valid room code required' };
      socket.emit('error:event', err);
      if (typeof ack === 'function') ack({ ok: false, error: err });
      return;
    }

    const { code } = parsed.data;
    try {
      await withRoomLock(code, async () => {
        const room = await Room.findOne({ code, status: 'ACTIVE' });
        if (!room) {
          const err = { code: 'ROOM_NOT_FOUND', message: 'Room not found or closed' };
          socket.emit('error:event', err);
          if (typeof ack === 'function') ack({ ok: false, error: err });
          return;
        }

        const user = socket.data.user;
        if (user.isGuest && user.roomCode && user.roomCode !== code) {
          const err = { code: 'FORBIDDEN', message: 'Guest session is scoped to a different room' };
          socket.emit('error:event', err);
          if (typeof ack === 'function') ack({ ok: false, error: err });
          return;
        }

        const member = await joinRoomMember(room, user, { setOnline: true });
        socket.join(code);
        socket.data.currentRoomCode = code;

        const snapshot = await buildRoomSnapshot(room, Date.now());
        socket.emit('room:snapshot', { ...snapshot, myRole: member.role });

        socket.to(code).emit('room:members_updated', {
          members: snapshot.members,
          hostId: snapshot.room.hostId,
          skipProgress: snapshot.skipProgress,
          notice: `${user.name} joined the room`,
        });

        if (room.playback?.isPlaying && room.playback?.trackId) {
          await scheduleTrackEndTimer(code, io);
        }

        if (typeof ack === 'function') ack({ ok: true, snapshot });
      });
    } catch (err) {
      const errPayload = {
        code: err.code || 'JOIN_FAILED',
        message: err.message || 'Unable to join room',
      };
      socket.emit('error:event', errPayload);
      if (typeof ack === 'function') ack({ ok: false, error: errPayload });
    }
  });

  const handleLeave = async (code, removeMember = false) => {
    if (!code || mongoose.connection.readyState !== 1) return;
    await withRoomLock(code, async () => {
      if (mongoose.connection.readyState !== 1) return;
      const room = await Room.findOne({ code, status: 'ACTIVE' });
      if (!room) return;
      const user = socket.data.user;
      const member = findMember(room, user.id);
      if (!member) return;

      const { newHostId } = await leaveRoomMember(room, user.id, { removeMember, io });
      socket.leave(code);
      if (socket.data.currentRoomCode === code) {
        socket.data.currentRoomCode = null;
      }

      const roomDrifts = roomDriftsMap.get(code);
      if (roomDrifts) {
        roomDrifts.delete(user.id);
        io.to(code).emit('room:diagnostics', Array.from(roomDrifts.values()));
      }

      const snapshot = await buildRoomSnapshot(room);
      io.to(code).emit('room:members_updated', {
        members: snapshot.members,
        hostId: snapshot.room.hostId,
        newHostId,
        skipProgress: snapshot.skipProgress,
        notice: newHostId
          ? `${user.name} left — Host transferred`
          : `${user.name} left the room`,
      });
    });
  };

  socket.on('room:leave', async (payload) => {
    const code = String(payload?.code || socket.data.currentRoomCode || '').toUpperCase();
    const removeMember = payload?.disconnectOnly ? false : true;
    await handleLeave(code, removeMember);
  });

  socket.on('disconnect', async () => {
    const code = socket.data.currentRoomCode;
    if (code) {
      await handleLeave(code, false);
    }
  });
}
