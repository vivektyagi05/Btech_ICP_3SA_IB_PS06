import { z } from 'zod';
import { Room } from '../models/Room.js';
import { RoomHistory } from '../models/RoomHistory.js';
import { Message } from '../models/Message.js';
import { AppError, escapeRegex, parseListQuery, sendSuccess } from '../utils/apiResponse.js';
import { withRoomLock } from '../utils/roomLock.js';
import {
  buildRoomSnapshot,
  createRoom,
  findMember,
  isUserBannedFromRoom,
  joinRoomMember,
  leaveRoomMember,
} from '../services/room.manager.js';
import { clearTrackEndTimer, serializePlaybackState } from '../services/playback.service.js';
import { getVibeSuggestionsForRoom } from '../services/vibe.service.js';

export const createRoomSchema = z.object({
  name: z.string().trim().min(2, 'Room name must be at least 2 characters').max(80),
  visibility: z.enum(['PUBLIC', 'PRIVATE']).default('PUBLIC'),
  coverUrl: z.string().trim().url('Cover URL must be valid').optional().or(z.literal('')),
});

export const updateSettingsSchema = z.object({
  visibility: z.enum(['PUBLIC', 'PRIVATE']).optional(),
  whoCanAdd: z.enum(['ALL', 'DJ_ONLY', 'HOST_ONLY']).optional(),
  skipThresholdPct: z.number().int().min(10).max(100).optional(),
});

export const memberRoleSchema = z.object({
  role: z.enum(['DJ', 'LISTENER']),
});

export const muteSchema = z.object({
  isMuted: z.boolean(),
});

export const transferHostSchema = z.object({
  targetUserId: z.string().min(1),
});

function assertGuestRoomScope(user, code) {
  if (user?.isGuest && user.roomCode && user.roomCode !== String(code).toUpperCase()) {
    throw new AppError(403, 'FORBIDDEN', 'Guest session is scoped to a different room');
  }
}

async function evictUserSocketsFromRoom(io, code, targetUserId) {
  if (!io) return;
  const sockets = await io.in(code).fetchSockets();
  for (const s of sockets) {
    if (String(s.data?.user?.id) === String(targetUserId)) {
      s.leave(code);
      if (s.data.currentRoomCode === code) {
        s.data.currentRoomCode = null;
      }
    }
  }
}

async function loadRoomForMember(code, user) {
  const upperCode = String(code).toUpperCase();
  assertGuestRoomScope(user, upperCode);
  const room = await Room.findOne({ code: upperCode, status: 'ACTIVE' });
  if (!room) throw new AppError(404, 'ROOM_NOT_FOUND', 'Room not found or has ended');
  if (isUserBannedFromRoom(room, user.id)) {
    throw new AppError(403, 'BANNED_FROM_ROOM', 'You have been banned from this room');
  }
  const member = findMember(room, user.id);
  if (!member) {
    throw new AppError(403, 'NOT_ROOM_MEMBER', 'Join the room first to access its details');
  }
  return { room, member };
}

export async function createRoomHandler(req, res) {
  const { name, visibility, coverUrl } = req.body;
  const room = await createRoom({
    name,
    visibility,
    coverUrl: coverUrl || undefined,
    hostUser: req.user,
  });
  const snapshot = await buildRoomSnapshot(room);
  return sendSuccess(res, snapshot, 'Room created successfully', 201);
}

export async function listPublicRooms(req, res) {
  const { page, limit, skip, search } = parseListQuery(req.query);
  const filter = { visibility: 'PUBLIC', status: 'ACTIVE' };
  if (search) {
    const safeSearch = escapeRegex(search);
    filter.$or = [
      { name: { $regex: safeSearch, $options: 'i' } },
      { code: { $regex: safeSearch, $options: 'i' } },
    ];
  }

  const [rooms, total] = await Promise.all([
    Room.find(filter)
      .sort('-updatedAt')
      .skip(skip)
      .limit(limit)
      .populate('hostId', 'name avatarUrl')
      .populate('playback.trackId', 'title artist coverUrl')
      .lean(),
    Room.countDocuments(filter),
  ]);

  const items = rooms.map((r) => ({
    id: String(r._id),
    code: r.code,
    name: r.name,
    coverUrl: r.coverUrl,
    visibility: r.visibility,
    host: r.hostId ? { id: String(r.hostId._id), name: r.hostId.name } : null,
    listenersCount: (r.members || []).filter((m) => m.isOnline).length || (r.members || []).length,
    currentTrack: r.playback?.trackId
      ? {
          title: r.playback.trackId.title,
          artist: r.playback.trackId.artist,
          coverUrl: r.playback.trackId.coverUrl,
          isPlaying: Boolean(r.playback.isPlaying),
        }
      : null,
    updatedAt: r.updatedAt,
  }));

  return sendSuccess(res, {
    items,
    page,
    limit,
    total,
    totalPages: Math.max(1, Math.ceil(total / limit)),
  });
}

export async function listRecentRooms(req, res) {
  const rooms = await Room.find({
    status: 'ACTIVE',
    'members.userId': req.user._id,
  })
    .sort('-updatedAt')
    .limit(8)
    .populate('hostId', 'name')
    .populate('playback.trackId', 'title artist coverUrl')
    .lean();

  const items = rooms.map((r) => ({
    id: String(r._id),
    code: r.code,
    name: r.name,
    coverUrl: r.coverUrl,
    visibility: r.visibility,
    host: r.hostId ? { id: String(r.hostId._id), name: r.hostId.name } : null,
    listenersCount: (r.members || []).filter((m) => m.isOnline).length || (r.members || []).length,
    currentTrack: r.playback?.trackId
      ? {
          title: r.playback.trackId.title,
          artist: r.playback.trackId.artist,
          coverUrl: r.playback.trackId.coverUrl,
          isPlaying: Boolean(r.playback.isPlaying),
        }
      : null,
  }));

  return sendSuccess(res, { items });
}

export async function getRoomByCode(req, res) {
  const code = String(req.params.code).toUpperCase();
  assertGuestRoomScope(req.user, code);
  const result = await withRoomLock(code, async () => {
    const room = await Room.findOne({ code, status: 'ACTIVE' });
    if (!room) throw new AppError(404, 'ROOM_NOT_FOUND', 'Room not found or has ended');

    if (isUserBannedFromRoom(room, req.user.id)) {
      throw new AppError(403, 'BANNED_FROM_ROOM', 'You are banned from this room');
    }

    let member = findMember(room, req.user.id);
    if (!member) {
      // Allow joining directly via room code/invite link once authenticated
      member = await joinRoomMember(room, req.user, { setOnline: true });
    }

    const snapshot = await buildRoomSnapshot(room);
    return { ...snapshot, myRole: member.role };
  });
  return sendSuccess(res, result);
}

export async function joinRoomHttp(req, res) {
  const code = String(req.params.code).toUpperCase();
  assertGuestRoomScope(req.user, code);
  const result = await withRoomLock(code, async () => {
    const room = await Room.findOne({ code, status: 'ACTIVE' });
    if (!room) throw new AppError(404, 'ROOM_NOT_FOUND', 'Invalid room code or room closed');
    const member = await joinRoomMember(room, req.user, { setOnline: true });
    const snapshot = await buildRoomSnapshot(room);
    return { ...snapshot, myRole: member.role };
  });
  return sendSuccess(res, result, 'Joined room');
}

export async function leaveRoomHttp(req, res) {
  const code = String(req.params.code).toUpperCase();
  assertGuestRoomScope(req.user, code);
  const io = req.app.get('io');
  const newHostId = await withRoomLock(code, async () => {
    const room = await Room.findOne({ code, status: 'ACTIVE' });
    if (!room) throw new AppError(404, 'ROOM_NOT_FOUND', 'Room not found');

    const { newHostId: nextHost } = await leaveRoomMember(room, req.user.id, { removeMember: true, io });
    if (io) {
      await evictUserSocketsFromRoom(io, room.code, req.user.id);
      const snapshot = await buildRoomSnapshot(room);
      io.to(room.code).emit('room:members_updated', {
        members: snapshot.members,
        hostId: snapshot.room.hostId,
        newHostId: nextHost,
        skipProgress: snapshot.skipProgress,
      });
    }
    return nextHost;
  });
  return sendSuccess(res, { left: true, newHostId }, 'Left room');
}

export async function updateRoomSettings(req, res) {
  const code = String(req.params.code).toUpperCase();
  const io = req.app.get('io');
  const snapshot = await withRoomLock(code, async () => {
    const { room, member } = await loadRoomForMember(code, req.user);
    if (member.role !== 'HOST') {
      throw new AppError(403, 'FORBIDDEN', 'Only the room Host can change settings');
    }
    const { visibility, whoCanAdd, skipThresholdPct } = req.body;
    if (visibility) room.visibility = visibility;
    if (whoCanAdd) room.settings.whoCanAdd = whoCanAdd;
    if (skipThresholdPct !== undefined) room.settings.skipThresholdPct = skipThresholdPct;
    await room.save();

    const snap = await buildRoomSnapshot(room);
    if (io) {
      io.to(room.code).emit('room:settings_updated', {
        visibility: room.visibility,
        settings: room.settings,
        skipProgress: snap.skipProgress,
      });
    }
    return snap;
  });
  return sendSuccess(res, { room: snapshot.room }, 'Room settings updated');
}

export async function updateMemberRole(req, res) {
  const code = String(req.params.code).toUpperCase();
  const io = req.app.get('io');
  const snapshot = await withRoomLock(code, async () => {
    const { room, member } = await loadRoomForMember(code, req.user);
    if (member.role !== 'HOST') {
      throw new AppError(403, 'FORBIDDEN', 'Only the Host can grant or revoke DJ permissions');
    }
    const target = findMember(room, req.params.userId);
    if (!target) throw new AppError(404, 'MEMBER_NOT_FOUND', 'Target user is not in this room');
    if (target.role === 'HOST') {
      throw new AppError(400, 'CANNOT_DEMOTE_HOST', 'Use host transfer to change the Host');
    }

    target.role = req.body.role;
    await room.save();

    const snap = await buildRoomSnapshot(room);
    if (io) {
      io.to(room.code).emit('room:members_updated', {
        members: snap.members,
        hostId: snap.room.hostId,
      });
    }
    return snap;
  });
  return sendSuccess(res, { members: snapshot.members }, `Updated role to ${req.body.role}`);
}

export async function kickMember(req, res) {
  const code = String(req.params.code).toUpperCase();
  const io = req.app.get('io');
  const snapshot = await withRoomLock(code, async () => {
    const { room, member } = await loadRoomForMember(code, req.user);
    if (member.role !== 'HOST') {
      throw new AppError(403, 'FORBIDDEN', 'Only the Host can kick members');
    }
    const targetId = req.params.userId;
    if (String(targetId) === String(req.user.id)) {
      throw new AppError(400, 'INVALID_ACTION', 'Host cannot kick themselves');
    }
    const target = findMember(room, targetId);
    if (!target) {
      throw new AppError(404, 'MEMBER_NOT_FOUND', 'Target user is not in this room');
    }
    room.members = room.members.filter((m) => String(m.userId) !== String(targetId));
    room.skipVotes = room.skipVotes.filter((v) => String(v) !== String(targetId));
    await room.save();

    const snap = await buildRoomSnapshot(room);
    if (io) {
      io.to(room.code).emit('room:kicked', { userId: String(targetId), banned: false, reason: 'Removed by Host' });
      await evictUserSocketsFromRoom(io, room.code, targetId);
      io.to(room.code).emit('room:members_updated', {
        members: snap.members,
        hostId: snap.room.hostId,
        skipProgress: snap.skipProgress,
      });
    }
    return snap;
  });
  return sendSuccess(res, { members: snapshot.members }, 'Member kicked');
}

export async function banMember(req, res) {
  const code = String(req.params.code).toUpperCase();
  const io = req.app.get('io');
  const snapshot = await withRoomLock(code, async () => {
    const { room, member } = await loadRoomForMember(code, req.user);
    if (member.role !== 'HOST') {
      throw new AppError(403, 'FORBIDDEN', 'Only the Host can ban members');
    }
    const targetId = req.params.userId;
    if (String(targetId) === String(req.user.id)) {
      throw new AppError(400, 'INVALID_ACTION', 'Host cannot ban themselves');
    }
    if (!isUserBannedFromRoom(room, targetId)) {
      room.bans.push(targetId);
    }
    room.members = room.members.filter((m) => String(m.userId) !== String(targetId));
    room.skipVotes = room.skipVotes.filter((v) => String(v) !== String(targetId));
    await room.save();

    const snap = await buildRoomSnapshot(room);
    if (io) {
      io.to(room.code).emit('room:kicked', {
        userId: String(targetId),
        banned: true,
        reason: 'Banned by Host',
      });
      await evictUserSocketsFromRoom(io, room.code, targetId);
      io.to(room.code).emit('room:members_updated', {
        members: snap.members,
        hostId: snap.room.hostId,
        skipProgress: snap.skipProgress,
      });
    }
    return snap;
  });
  return sendSuccess(res, { members: snapshot.members }, 'Member banned from room');
}

export async function muteMember(req, res) {
  const code = String(req.params.code).toUpperCase();
  const io = req.app.get('io');
  const { snapshot, isMuted } = await withRoomLock(code, async () => {
    const { room, member } = await loadRoomForMember(code, req.user);
    if (member.role !== 'HOST') {
      throw new AppError(403, 'FORBIDDEN', 'Only the Host can mute members');
    }
    const target = findMember(room, req.params.userId);
    if (!target) throw new AppError(404, 'MEMBER_NOT_FOUND', 'Member not found');
    if (target.role === 'HOST') throw new AppError(400, 'INVALID_ACTION', 'Cannot mute Host');
    target.isMuted = Boolean(req.body.isMuted);
    await room.save();

    const snap = await buildRoomSnapshot(room);
    if (io) {
      io.to(room.code).emit('room:members_updated', {
        members: snap.members,
        hostId: snap.room.hostId,
      });
    }
    return { snapshot: snap, isMuted: target.isMuted };
  });
  return sendSuccess(res, { members: snapshot.members }, isMuted ? 'Member muted' : 'Member unmuted');
}

export async function transferHost(req, res) {
  const code = String(req.params.code).toUpperCase();
  const io = req.app.get('io');
  const snapshot = await withRoomLock(code, async () => {
    const { room, member } = await loadRoomForMember(code, req.user);
    if (member.role !== 'HOST') {
      throw new AppError(403, 'FORBIDDEN', 'Only the Host can transfer Host privileges');
    }
    const target = findMember(room, req.body.targetUserId);
    if (!target || target.isGuest) {
      throw new AppError(400, 'INVALID_TARGET', 'Target must be a registered member in the room');
    }
    member.role = 'DJ';
    target.role = 'HOST';
    room.hostId = target.userId;
    await room.save();

    const snap = await buildRoomSnapshot(room);
    if (io) {
      io.to(room.code).emit('room:members_updated', {
        members: snap.members,
        hostId: snap.room.hostId,
      });
    }
    return snap;
  });
  return sendSuccess(res, { hostId: snapshot.room.hostId, members: snapshot.members }, 'Host transferred');
}

export async function endRoom(req, res) {
  const code = String(req.params.code).toUpperCase();
  const io = req.app.get('io');
  await withRoomLock(code, async () => {
    const { room, member } = await loadRoomForMember(code, req.user);
    if (member.role !== 'HOST') {
      throw new AppError(403, 'FORBIDDEN', 'Only the Host can end this room');
    }
    room.status = 'CLOSED';
    room.playback.isPlaying = false;
    room.playback.version = (room.playback.version || 1) + 1;
    await room.save();
    clearTrackEndTimer(room.code);

    if (io) {
      const state = await serializePlaybackState(room.playback);
      io.to(room.code).emit('playback:state', state);
      io.to(room.code).emit('room:closed', { code: room.code, reason: 'Host ended the session' });
      io.in(room.code).socketsLeave(room.code);
    }
  });
  return sendSuccess(res, { closed: true }, 'Room closed');
}

export async function getRoomHistory(req, res) {
  const { room } = await loadRoomForMember(req.params.code, req.user);
  const { page, limit, skip } = parseListQuery(req.query);

  const [items, total] = await Promise.all([
    RoomHistory.find({ roomId: room._id })
      .sort('-startedAt')
      .skip(skip)
      .limit(limit)
      .populate('trackId', 'title artist coverUrl durationMs licence attribution')
      .populate('addedBy', 'name')
      .lean(),
    RoomHistory.countDocuments({ roomId: room._id }),
  ]);

  return sendSuccess(res, {
    items,
    page,
    limit,
    total,
    totalPages: Math.max(1, Math.ceil(total / limit)),
  });
}

export async function getRoomMessages(req, res) {
  const { room } = await loadRoomForMember(req.params.code, req.user);
  const items = await Message.find({ roomId: room._id }).sort('-at').limit(60).lean();
  return sendSuccess(res, { items: items.reverse() });
}

export async function getVibeSuggestions(req, res) {
  const { room } = await loadRoomForMember(req.params.code, req.user);
  const suggestions = await getVibeSuggestionsForRoom(room, 6);
  return sendSuccess(res, { items: suggestions });
}
