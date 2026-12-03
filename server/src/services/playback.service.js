import { Room } from '../models/Room.js';
import { Track } from '../models/Track.js';
import { RoomHistory } from '../models/RoomHistory.js';
import { User } from '../models/User.js';
import { AppError } from '../utils/apiResponse.js';

// Active server-side track-end timers keyed by roomCode
const trackEndTimers = new Map();

/**
 * Computes authoritative playback position in milliseconds at `now`.
 */
export function computeExpectedPositionMs(playback, now = Date.now()) {
  if (!playback || !playback.trackId) return 0;
  if (!playback.isPlaying) return Math.max(0, playback.positionMs || 0);
  const elapsed = Math.max(0, now - (playback.updatedAtServer || now));
  return Math.max(0, (playback.positionMs || 0) + elapsed);
}

/**
 * Pure helper to calculate skip threshold count.
 */
export function calculateSkipNeeded(activeMembersCount, skipThresholdPct = 60) {
  const safeMembers = Math.max(1, activeMembersCount);
  const safePct = Math.min(100, Math.max(1, skipThresholdPct));
  return Math.ceil((safeMembers * safePct) / 100);
}

export function clearTrackEndTimer(roomCode) {
  const code = String(roomCode).toUpperCase();
  const existing = trackEndTimers.get(code);
  if (existing) {
    clearTimeout(existing);
    trackEndTimers.delete(code);
  }
}

async function awardListeningMinutes(room, durationPlayedMs) {
  if (!durationPlayedMs || durationPlayedMs < 5000) return;
  const minutes = Math.min(20, durationPlayedMs / 60000);
  const onlineRegisteredIds = room.members
    .filter((m) => m.isOnline && !m.isGuest)
    .map((m) => m.userId);
  if (onlineRegisteredIds.length === 0) return;

  const trackKey = room.playback?.trackId ? String(room.playback.trackId) : null;
  const incUpdate = {
    'stats.minutesListened': minutes,
    'stats.tracksPlayed': 1,
  };
  if (trackKey) {
    incUpdate[`stats.trackCounts.${trackKey}`] = 1;
  }

  await User.updateMany(
    { _id: { $in: onlineRegisteredIds } },
    { $inc: incUpdate }
  ).catch(() => {});
}

export async function serializePlaybackState(playback) {
  let track = null;
  if (playback?.trackId) {
    track = await Track.findById(playback.trackId).lean();
  }
  return {
    trackId: playback?.trackId ? String(playback.trackId) : null,
    track: track
      ? {
          _id: String(track._id),
          title: track.title,
          artist: track.artist,
          album: track.album,
          genre: track.genre,
          moods: track.moods,
          durationMs: track.durationMs,
          coverUrl: track.coverUrl,
          source: track.source,
          licence: track.licence,
          attribution: track.attribution,
        }
      : null,
    addedBy: playback?.addedBy ? String(playback.addedBy) : null,
    addedByName: playback?.addedByName || '',
    isPlaying: Boolean(playback?.isPlaying),
    positionMs: Math.max(0, Math.round(playback?.positionMs || 0)),
    updatedAtServer: playback?.updatedAtServer || Date.now(),
    version: playback?.version || 1,
  };
}

/**
 * Advances room playback to the next track in queue or transitions to idle state.
 */
export async function advanceToNextTrack(room, { skipped = false, io = null, now = Date.now() } = {}) {
  clearTrackEndTimer(room.code);

  if (room.playback?.trackId) {
    const elapsed = computeExpectedPositionMs(room.playback, now);
    await awardListeningMinutes(room, elapsed);
    await RoomHistory.findOneAndUpdate(
      { roomId: room._id, trackId: room.playback.trackId },
      { $set: { skipped } },
      { sort: { startedAt: -1 } }
    );
  }

  const nextItem = room.queue.shift();
  let queueChanged = false;

  if (nextItem) {
    queueChanged = true;
    room.queueVersion = (room.queueVersion || 1) + 1;
    const nextTrack = await Track.findById(nextItem.trackId);
    if (!nextTrack || !nextTrack.licence) {
      return advanceToNextTrack(room, { skipped: false, io, now });
    }
    room.playback = {
      trackId: nextTrack._id,
      addedBy: nextItem.addedBy,
      addedByName: nextItem.addedByName || 'Member',
      isPlaying: true,
      positionMs: 0,
      updatedAtServer: now,
      version: (room.playback?.version || 1) + 1,
    };
    await RoomHistory.create({
      roomId: room._id,
      trackId: nextTrack._id,
      addedBy: nextItem.addedBy,
      startedAt: new Date(now),
      skipped: false,
    });
  } else {
    room.playback = {
      trackId: null,
      addedBy: null,
      addedByName: '',
      isPlaying: false,
      positionMs: 0,
      updatedAtServer: now,
      version: (room.playback?.version || 1) + 1,
    };
  }

  room.skipVotes = [];
  await room.save();

  if (io) {
    const payload = await serializePlaybackState(room.playback);
    io.to(room.code).emit('playback:state', payload);
    if (queueChanged) {
      await room.populate('queue.trackId');
      io.to(room.code).emit('queue:updated', {
        queue: room.queue,
        queueVersion: room.queueVersion,
      });
    }
    const onlineCount = room.members.filter((m) => m.isOnline).length;
    io.to(room.code).emit('skip:progress', {
      votes: 0,
      needed: calculateSkipNeeded(onlineCount, room.settings?.skipThresholdPct),
      voters: [],
    });
  }

  if (room.playback.isPlaying && room.playback.trackId && io) {
    await scheduleTrackEndTimer(room.code, io);
  }
  return room;
}

/**
 * Schedules the authoritative server-side track completion timer.
 */
export async function scheduleTrackEndTimer(roomCode, io) {
  const code = String(roomCode).toUpperCase();
  clearTrackEndTimer(code);

  const room = await Room.findOne({ code, status: 'ACTIVE' });
  if (!room || !room.playback?.isPlaying || !room.playback?.trackId) return;

  const track = await Track.findById(room.playback.trackId).lean();
  if (!track || !track.durationMs) return;

  const currentPos = computeExpectedPositionMs(room.playback, Date.now());
  const remainingMs = Math.max(150, track.durationMs - currentPos);
  const expectedVersion = room.playback.version;

  const timer = setTimeout(async () => {
    trackEndTimers.delete(code);
    try {
      const latestRoom = await Room.findOne({ code, status: 'ACTIVE' });
      if (!latestRoom) return;
      if (!latestRoom.playback?.isPlaying) return;
      if (latestRoom.playback?.version !== expectedVersion) return;
      await advanceToNextTrack(latestRoom, { skipped: false, io, now: Date.now() });
    } catch (err) {
      console.error(`[PlaybackTimer:${code}]`, err.message);
    }
  }, remainingMs);

  if (typeof timer.unref === 'function') timer.unref();
  trackEndTimers.set(code, timer);
}

export async function restoreActiveRoomTimers(io) {
  const activePlayingRooms = await Room.find({
    status: 'ACTIVE',
    'playback.isPlaying': true,
    'playback.trackId': { $ne: null },
  })
    .select('code')
    .lean();

  for (const r of activePlayingRooms) {
    await scheduleTrackEndTimer(r.code, io);
  }
}

/**
 * Applies a Host/DJ playback command (PLAY | PAUSE | SEEK | SKIP) sequentially.
 */
export async function applyPlaybackCommand({
  room,
  memberRole,
  action,
  positionMs,
  trackId,
  userId,
  userName,
  io = null,
}) {
  if (memberRole !== 'HOST' && memberRole !== 'DJ') {
    throw new AppError(403, 'FORBIDDEN', 'Only Host or DJ can control playback');
  }

  const now = Date.now();
  const prev = room.playback || { version: 1, positionMs: 0, isPlaying: false };
  let resetSkipProgress = false;

  if (action === 'SKIP') {
    return advanceToNextTrack(room, { skipped: true, io, now });
  }

  if (action === 'PLAY') {
    if (trackId) {
      const chosenTrack = await Track.findById(trackId);
      if (!chosenTrack || !chosenTrack.isActive || !chosenTrack.licence) {
        throw new AppError(400, 'INVALID_TRACK', 'Track is missing or lacks licence metadata');
      }
      if (chosenTrack.roomId && String(chosenTrack.roomId) !== String(room._id)) {
        throw new AppError(403, 'FORBIDDEN', 'This private track belongs to another room');
      }
      if (prev.trackId) {
        await awardListeningMinutes(room, computeExpectedPositionMs(prev, now));
      }
      room.playback = {
        trackId: chosenTrack._id,
        addedBy: userId,
        addedByName: userName || 'Host',
        isPlaying: true,
        positionMs: 0,
        updatedAtServer: now,
        version: (prev.version || 1) + 1,
      };
      room.skipVotes = [];
      resetSkipProgress = true;
      await RoomHistory.create({
        roomId: room._id,
        trackId: chosenTrack._id,
        addedBy: userId,
        startedAt: new Date(now),
        skipped: false,
      });
    } else if (!prev.trackId) {
      if (room.queue.length === 0) {
        throw new AppError(400, 'QUEUE_EMPTY', 'Add a song to the queue first');
      }
      return advanceToNextTrack(room, { skipped: false, io, now });
    } else {
      room.playback = {
        trackId: prev.trackId,
        addedBy: prev.addedBy,
        addedByName: prev.addedByName,
        isPlaying: true,
        positionMs: prev.isPlaying ? computeExpectedPositionMs(prev, now) : prev.positionMs || 0,
        updatedAtServer: now,
        version: (prev.version || 1) + 1,
      };
    }
  } else if (action === 'PAUSE') {
    if (!prev.trackId) {
      throw new AppError(400, 'NO_ACTIVE_TRACK', 'Nothing is currently playing');
    }
    const frozenPos = computeExpectedPositionMs(prev, now);
    room.playback = {
      trackId: prev.trackId,
      addedBy: prev.addedBy,
      addedByName: prev.addedByName,
      isPlaying: false,
      positionMs: frozenPos,
      updatedAtServer: now,
      version: (prev.version || 1) + 1,
    };
    clearTrackEndTimer(room.code);
  } else if (action === 'SEEK') {
    if (!prev.trackId) {
      throw new AppError(400, 'NO_ACTIVE_TRACK', 'Cannot seek without an active track');
    }
    const track = await Track.findById(prev.trackId).lean();
    const maxMs = track?.durationMs || 600000;
    const clampedPos = Math.max(0, Math.min(maxMs, Number(positionMs) || 0));
    room.playback = {
      trackId: prev.trackId,
      addedBy: prev.addedBy,
      addedByName: prev.addedByName,
      isPlaying: Boolean(prev.isPlaying),
      positionMs: clampedPos,
      updatedAtServer: now,
      version: (prev.version || 1) + 1,
    };
  } else {
    throw new AppError(400, 'INVALID_ACTION', `Unsupported playback action: ${action}`);
  }

  await room.save();

  if (io) {
    const statePayload = await serializePlaybackState(room.playback);
    io.to(room.code).emit('playback:state', statePayload);
    if (resetSkipProgress) {
      const onlineCount = room.members.filter((m) => m.isOnline).length;
      io.to(room.code).emit('skip:progress', {
        votes: 0,
        needed: calculateSkipNeeded(onlineCount, room.settings?.skipThresholdPct),
        voters: [],
      });
    }
    if (room.playback.isPlaying) {
      await scheduleTrackEndTimer(room.code, io);
    } else {
      clearTrackEndTimer(room.code);
    }
  }

  return room;
}
