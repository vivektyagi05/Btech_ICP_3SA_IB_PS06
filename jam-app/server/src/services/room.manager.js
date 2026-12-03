import { Room } from '../models/Room.js';
import { AppError } from '../utils/apiResponse.js';
import { generateRoomCode } from '../utils/roomCode.js';
import {
  calculateSkipNeeded,
  clearTrackEndTimer,
  serializePlaybackState,
} from './playback.service.js';

const emptyCloseTimers = new Map();
const EMPTY_ROOM_CLOSE_MS = 10 * 60 * 1000; // 10 minutes per PS06 Section 12

export function clearEmptyCloseTimer(roomCode) {
  const code = String(roomCode).toUpperCase();
  const existing = emptyCloseTimers.get(code);
  if (existing) {
    clearTimeout(existing);
    emptyCloseTimers.delete(code);
  }
}

export function scheduleEmptyCloseTimer(roomCode, io = null, delayMs = EMPTY_ROOM_CLOSE_MS) {
  const code = String(roomCode).toUpperCase();
  clearEmptyCloseTimer(code);
  const timer = setTimeout(async () => {
    emptyCloseTimers.delete(code);
    try {
      const room = await Room.findOne({ code, status: 'ACTIVE' });
      if (!room) return;
      const onlineCount = room.members.filter((m) => m.isOnline).length;
      if (onlineCount === 0) {
        room.status = 'CLOSED';
        await room.save();
        clearTrackEndTimer(code);
        if (io) {
          io.to(code).emit('room:closed', { code, reason: 'Room closed after 10 minutes of inactivity' });
        }
      }
    } catch (err) {
      console.error(`[EmptyClose:${code}]`, err.message);
    }
  }, delayMs);
  if (typeof timer.unref === 'function') timer.unref();
  emptyCloseTimers.set(code, timer);
}

export async function createRoom({ name, visibility, coverUrl, hostUser }) {
  let code = generateRoomCode();
  for (let i = 0; i < 5; i += 1) {
    const exists = await Room.exists({ code });
    if (!exists) break;
    code = generateRoomCode();
  }

  const room = await Room.create({
    code,
    name,
    visibility: visibility || 'PUBLIC',
    ...(coverUrl ? { coverUrl } : {}),
    hostId: hostUser._id,
    members: [
      {
        userId: hostUser._id,
        role: 'HOST',
        joinedAt: new Date(),
        isOnline: true,
      },
    ],
    playback: {
      trackId: null,
      isPlaying: false,
      positionMs: 0,
      updatedAtServer: Date.now(),
      version: 1,
    },
  });

  return room;
}

export function findMember(room, userId) {
  return room.members.find((m) => String(m.userId?._id || m.userId) === String(userId));
}

export function isUserBannedFromRoom(room, userId) {
  return room.bans.some((b) => String(b) === String(userId));
}

/**
 * Joins a user (or guest) to an active room, enforcing bans.
 */
export async function joinRoomMember(room, user, { setOnline = true } = {}) {
  if (room.status !== 'ACTIVE') {
    throw new AppError(404, 'ROOM_CLOSED', 'This listening room has ended');
  }
  if (isUserBannedFromRoom(room, user.id)) {
    throw new AppError(403, 'BANNED_FROM_ROOM', 'You have been banned from this room');
  }

  clearEmptyCloseTimer(room.code);
  room.emptySince = null;

  let member = findMember(room, user.id);
  if (!member) {
    const isHost = String(room.hostId) === String(user.id);
    room.members.push({
      userId: user._id,
      guestName: user.isGuest ? user.name : '',
      isGuest: Boolean(user.isGuest),
      role: isHost ? 'HOST' : 'LISTENER',
      joinedAt: new Date(),
      isOnline: setOnline,
      isMuted: false,
    });
  } else {
    member.isOnline = setOnline;
  }

  await room.save();
  return findMember(room, user.id);
}

/**
 * Transfers host role if the leaving member was Host:
 * 1. Longest-present DJ
 * 2. Else longest-present Listener
 */
export function selectNextHost(members, leavingUserId) {
  const candidates = members.filter(
    (m) => String(m.userId?._id || m.userId) !== String(leavingUserId) && !m.isGuest
  );
  const onlineCandidates = candidates.filter((m) => m.isOnline);
  const pool = onlineCandidates.length > 0 ? onlineCandidates : candidates;
  if (pool.length === 0) return null;

  const djs = pool
    .filter((m) => m.role === 'DJ')
    .sort((a, b) => new Date(a.joinedAt) - new Date(b.joinedAt));
  if (djs.length > 0) return djs[0];

  const others = [...pool].sort((a, b) => new Date(a.joinedAt) - new Date(b.joinedAt));
  return others[0];
}

export async function leaveRoomMember(room, userId, { removeMember = false, io = null } = {}) {
  const member = findMember(room, userId);
  if (!member) return { room, newHostId: null };

  const wasHost = member.role === 'HOST' || String(room.hostId) === String(userId);
  let newHostId = null;

  if (removeMember) {
    room.members = room.members.filter((m) => String(m.userId?._id || m.userId) !== String(userId));
  } else {
    member.isOnline = false;
  }

  // Remove user's skip vote if they leave
  room.skipVotes = room.skipVotes.filter((v) => String(v) !== String(userId));

  if (wasHost) {
    const nextHost = selectNextHost(room.members, userId);
    if (nextHost) {
      member.role = 'LISTENER';
      nextHost.role = 'HOST';
      room.hostId = nextHost.userId?._id || nextHost.userId;
      newHostId = String(room.hostId);
    }
  }

  const onlineCount = room.members.filter((m) => m.isOnline).length;
  if (onlineCount === 0) {
    room.emptySince = new Date();
    scheduleEmptyCloseTimer(room.code, io);
  }

  await room.save();
  return { room, newHostId };
}

export async function buildRoomSnapshot(roomDoc, now = Date.now()) {
  const populated = await Room.findById(roomDoc._id)
    .populate('members.userId', 'name email avatarUrl role')
    .populate('queue.trackId')
    .lean();

  const members = (populated.members || []).map((m) => {
    const u = m.userId;
    const isPopulatedObj = u && typeof u === 'object' && u.name;
    return {
      userId: isPopulatedObj ? String(u._id) : String(m.userId),
      name: m.isGuest ? m.guestName : isPopulatedObj ? u.name : 'Listener',
      avatarUrl: isPopulatedObj ? u.avatarUrl || '' : '',
      isGuest: Boolean(m.isGuest),
      role: m.role,
      joinedAt: m.joinedAt,
      isOnline: Boolean(m.isOnline),
      isMuted: Boolean(m.isMuted),
    };
  });

  const queue = (populated.queue || [])
    .filter((q) => q.trackId)
    .map((q) => ({
      _id: String(q._id),
      trackId: q.trackId,
      addedBy: String(q.addedBy),
      addedByName: q.addedByName || 'Member',
      votes: (q.votes || []).map((v) => String(v)),
      addedAt: q.addedAt,
    }));

  const playback = await serializePlaybackState(populated.playback);
  const onlineCount = members.filter((m) => m.isOnline).length;
  const skipVoters = (populated.skipVotes || []).map((v) => String(v));

  return {
    room: {
      id: String(populated._id),
      code: populated.code,
      name: populated.name,
      coverUrl: populated.coverUrl,
      hostId: String(populated.hostId),
      visibility: populated.visibility,
      settings: populated.settings,
      status: populated.status,
    },
    members,
    queue,
    queueVersion: populated.queueVersion || 1,
    playback,
    skipProgress: {
      votes: skipVoters.length,
      needed: calculateSkipNeeded(onlineCount, populated.settings?.skipThresholdPct),
      voters: skipVoters,
    },
    serverNow: now,
  };
}
