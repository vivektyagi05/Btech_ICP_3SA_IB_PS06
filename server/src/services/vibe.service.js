import { Track } from '../models/Track.js';
import { RoomHistory } from '../models/RoomHistory.js';

/**
 * AI "Vibe" Suggestion Engine (P2):
 * Scores active licensed tracks in our library against the room's current track,
 * queue items, and recent RoomHistory genres + mood tags.
 */
export async function getVibeSuggestionsForRoom(room, limit = 5) {
  const recentHistory = await RoomHistory.find({ roomId: room._id })
    .sort({ startedAt: -1 })
    .limit(10)
    .populate('trackId')
    .lean();

  const excludeIds = new Set();
  if (room.playback?.trackId) excludeIds.add(String(room.playback.trackId));
  for (const q of room.queue || []) {
    excludeIds.add(String(q.trackId));
  }

  const genreWeights = new Map();
  const moodWeights = new Map();

  const addSignal = (track, weight = 1) => {
    if (!track) return;
    if (track.genre) {
      genreWeights.set(track.genre, (genreWeights.get(track.genre) || 0) + weight);
    }
    for (const mood of track.moods || []) {
      moodWeights.set(mood, (moodWeights.get(mood) || 0) + weight);
    }
  };

  if (room.playback?.trackId) {
    const current = await Track.findById(room.playback.trackId).lean();
    addSignal(current, 3);
  }
  for (const h of recentHistory) {
    addSignal(h.trackId, 2);
  }

  const candidates = await Track.find({
    isActive: true,
    licence: { $exists: true, $ne: '' },
    $or: [{ roomId: null }, { roomId: room._id }],
  }).lean();

  const scored = candidates
    .filter((t) => !excludeIds.has(String(t._id)))
    .map((track) => {
      let score = 0;
      const matchedReasons = [];

      const gScore = genreWeights.get(track.genre) || 0;
      if (gScore > 0) {
        score += gScore * 3;
        matchedReasons.push(`${track.genre} genre`);
      }

      const matchedMoods = [];
      for (const m of track.moods || []) {
        const mScore = moodWeights.get(m) || 0;
        if (mScore > 0) {
          score += mScore * 2;
          matchedMoods.push(m);
        }
      }
      if (matchedMoods.length > 0) {
        matchedReasons.push(`moods: ${matchedMoods.slice(0, 2).join(', ')}`);
      }

      return {
        track,
        score,
        reason:
          matchedReasons.length > 0
            ? `Matches room vibe (${matchedReasons.join(' • ')})`
            : 'Fresh licensed discovery from library',
      };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);

  return scored;
}
