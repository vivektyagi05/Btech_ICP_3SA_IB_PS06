import mongoose from 'mongoose';
import { User } from '../models/User.js';
import { Room } from '../models/Room.js';
import { Track } from '../models/Track.js';
import { AppError, sendSuccess } from '../utils/apiResponse.js';

export async function getMyStats(req, res) {
  if (req.user.isGuest) {
    return sendSuccess(res, {
      minutesListened: 0,
      tracksPlayed: 0,
      roomsJoined: [],
      topTracks: [],
    });
  }

  const user = await User.findById(req.user.id).lean();
  if (!user) throw new AppError(404, 'NOT_FOUND', 'User not found');

  const roomsJoinedDocs = await Room.find({ 'members.userId': user._id })
    .sort('-updatedAt')
    .limit(15)
    .select('code name visibility status coverUrl updatedAt')
    .lean();

  const rawCounts = user.stats?.trackCounts || {};
  const entries = Object.entries(rawCounts)
    .filter(([id]) => mongoose.Types.ObjectId.isValid(id))
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8);

  const trackDocs = entries.length
    ? await Track.find({ _id: { $in: entries.map(([id]) => id) } })
        .select('title artist coverUrl genre durationMs licence')
        .lean()
    : [];
  const trackMap = new Map(trackDocs.map((t) => [String(t._id), t]));

  const topTracks = entries
    .map(([id, playCount]) => {
      const track = trackMap.get(id);
      return track ? { ...track, playCount } : null;
    })
    .filter(Boolean);

  return sendSuccess(res, {
    user: {
      id: String(user._id),
      name: user.name,
      email: user.email,
      role: user.role,
      createdAt: user.createdAt,
    },
    minutesListened: Math.round((user.stats?.minutesListened || 0) * 10) / 10,
    tracksPlayed: user.stats?.tracksPlayed || 0,
    roomsJoined: roomsJoinedDocs,
    topTracks,
  });
}
