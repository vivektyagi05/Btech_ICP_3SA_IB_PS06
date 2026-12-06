import { Track } from '../models/Track.js';
import { AppError } from '../utils/apiResponse.js';

/**
 * Deterministic queue ordering:
 * 1. Votes count descending
 * 2. Time added ascending
 * 3. ObjectId tie-breaker
 */
export function sortQueueDeterministically(queue = []) {
  return [...queue].sort((a, b) => {
    const votesA = Array.isArray(a.votes) ? a.votes.length : 0;
    const votesB = Array.isArray(b.votes) ? b.votes.length : 0;
    if (votesB !== votesA) return votesB - votesA;

    const timeA = new Date(a.addedAt).getTime();
    const timeB = new Date(b.addedAt).getTime();
    if (timeA !== timeB) return timeA - timeB;

    return String(a._id).localeCompare(String(b._id));
  });
}

export function canMemberAddTrack(room, memberRole) {
  const policy = room.settings?.whoCanAdd || 'ALL';
  if (policy === 'HOST_ONLY') return memberRole === 'HOST';
  if (policy === 'DJ_ONLY') return memberRole === 'HOST' || memberRole === 'DJ';
  return memberRole === 'HOST' || memberRole === 'DJ' || memberRole === 'LISTENER';
}

export async function addTrackToQueue(room, { trackId, userId, userName, memberRole }) {
  if (!canMemberAddTrack(room, memberRole)) {
    throw new AppError(403, 'FORBIDDEN', 'Room settings do not allow your role to add tracks');
  }

  const track = await Track.findById(trackId);
  if (!track || !track.isActive) {
    throw new AppError(404, 'TRACK_NOT_FOUND', 'Track not found or unavailable');
  }
  if (!track.licence || !track.licence.trim()) {
    throw new AppError(403, 'UNLICENSED_TRACK', 'Only tracks with stored licence metadata can be queued');
  }
  if (track.roomId && String(track.roomId) !== String(room._id)) {
    throw new AppError(403, 'FORBIDDEN', 'This private track belongs to another room');
  }

  room.queue.push({
    trackId: track._id,
    addedBy: userId,
    addedByName: userName,
    votes: [],
    addedAt: new Date(),
  });
  room.queue = sortQueueDeterministically(room.queue);
  room.queueVersion = (room.queueVersion || 1) + 1;
  await room.save();
  return room;
}

export async function toggleQueueVote(room, { itemId, userId }) {
  const item = room.queue.id(itemId);
  if (!item) {
    throw new AppError(404, 'QUEUE_ITEM_NOT_FOUND', 'Queue item not found');
  }
  const uid = String(userId);
  const existingIdx = item.votes.findIndex((v) => String(v) === uid);
  if (existingIdx >= 0) {
    item.votes.splice(existingIdx, 1);
  } else {
    item.votes.push(userId);
  }
  room.queue = sortQueueDeterministically(room.queue);
  room.queueVersion = (room.queueVersion || 1) + 1;
  await room.save();
  return room;
}

export async function removeQueueItem(room, { itemId, userId, memberRole }) {
  const item = room.queue.id(itemId);
  if (!item) {
    throw new AppError(404, 'QUEUE_ITEM_NOT_FOUND', 'Queue item not found');
  }
  const isPrivileged = memberRole === 'HOST' || memberRole === 'DJ';
  const isOwner = String(item.addedBy) === String(userId);
  if (!isPrivileged && !isOwner) {
    throw new AppError(403, 'FORBIDDEN', 'Listeners can only remove tracks they added');
  }
  item.deleteOne();
  room.queueVersion = (room.queueVersion || 1) + 1;
  await room.save();
  return room;
}

export async function reorderQueue(room, { orderedIds, memberRole }) {
  if (memberRole !== 'HOST' && memberRole !== 'DJ') {
    throw new AppError(403, 'FORBIDDEN', 'Only Host or DJ can reorder the queue');
  }
  const byId = new Map(room.queue.map((item) => [String(item._id), item]));
  const nextQueue = [];
  const seen = new Set();

  for (const id of orderedIds) {
    const key = String(id);
    if (byId.has(key) && !seen.has(key)) {
      nextQueue.push(byId.get(key));
      seen.add(key);
    }
  }
  for (const item of room.queue) {
    const key = String(item._id);
    if (!seen.has(key)) {
      nextQueue.push(item);
    }
  }

  room.queue = nextQueue;
  room.queueVersion = (room.queueVersion || 1) + 1;
  await room.save();
  return room;
}
