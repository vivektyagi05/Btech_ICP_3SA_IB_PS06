import fs from 'fs';
import path from 'path';
import { z } from 'zod';
import { Track } from '../models/Track.js';
import { Room } from '../models/Room.js';
import { User } from '../models/User.js';
import { RoomHistory } from '../models/RoomHistory.js';
import { AppError, escapeRegex, parseListQuery, sendSuccess } from '../utils/apiResponse.js';
import { processAudioUpload } from './track.controller.js';
import { clearTrackEndTimer } from '../services/playback.service.js';
import { UPLOAD_DIR } from '../middlewares/upload.js';

export const updateTrackSchema = z.object({
  title: z.string().trim().min(1).max(140).optional(),
  artist: z.string().trim().min(1).max(120).optional(),
  genre: z.string().trim().min(1).max(60).optional(),
  licence: z.string().trim().min(1).optional(),
  attribution: z.string().trim().min(1).optional(),
  isActive: z.boolean().optional(),
});

export async function uploadGlobalTrack(req, res) {
  const track = await processAudioUpload({
    file: req.file,
    body: req.body,
    userId: req.user._id,
    roomId: null,
  });
  return sendSuccess(res, { track }, 'Global track uploaded successfully', 201);
}

export async function listAdminTracks(req, res) {
  const { page, limit, skip, sort, search } = parseListQuery(req.query);
  const filter = {};
  if (search) {
    const safeSearch = escapeRegex(search);
    filter.$or = [
      { title: { $regex: safeSearch, $options: 'i' } },
      { artist: { $regex: safeSearch, $options: 'i' } },
      { genre: { $regex: safeSearch, $options: 'i' } },
    ];
  }
  const [items, total] = await Promise.all([
    Track.find(filter).sort(sort).skip(skip).limit(limit).lean(),
    Track.countDocuments(filter),
  ]);
  return sendSuccess(res, {
    items,
    page,
    limit,
    total,
    totalPages: Math.max(1, Math.ceil(total / limit)),
  });
}

export async function updateAdminTrack(req, res) {
  const track = await Track.findByIdAndUpdate(req.params.id, { $set: req.body }, { new: true });
  if (!track) throw new AppError(404, 'TRACK_NOT_FOUND', 'Track not found');
  return sendSuccess(res, { track }, 'Track updated');
}

export async function deleteAdminTrack(req, res) {
  const track = await Track.findByIdAndDelete(req.params.id);
  if (!track) throw new AppError(404, 'TRACK_NOT_FOUND', 'Track not found');
  if (track.audioUrl?.startsWith('local://')) {
    const filename = path.basename(track.audioUrl.replace('local://', ''));
    const filePath = path.resolve(UPLOAD_DIR, filename);
    fs.unlink(filePath, () => {});
  }
  return sendSuccess(res, { deleted: true }, 'Track removed');
}

export async function listAdminRooms(req, res) {
  const { page, limit, skip, search } = parseListQuery(req.query);
  const safeSearch = escapeRegex(search);
  const filter = search
    ? { $or: [{ name: { $regex: safeSearch, $options: 'i' } }, { code: { $regex: safeSearch, $options: 'i' } }] }
    : {};
  const [items, total] = await Promise.all([
    Room.find(filter)
      .sort('-createdAt')
      .skip(skip)
      .limit(limit)
      .populate('hostId', 'name email')
      .populate('playback.trackId', 'title artist')
      .lean(),
    Room.countDocuments(filter),
  ]);
  return sendSuccess(res, {
    items,
    page,
    limit,
    total,
    totalPages: Math.max(1, Math.ceil(total / limit)),
  });
}

export async function closeAdminRoom(req, res) {
  const code = String(req.params.code).toUpperCase();
  const room = await Room.findOne({ code });
  if (!room) throw new AppError(404, 'ROOM_NOT_FOUND', 'Room not found');
  room.status = 'CLOSED';
  room.playback.isPlaying = false;
  await room.save();
  clearTrackEndTimer(room.code);
  const io = req.app.get('io');
  if (io) {
    io.to(room.code).emit('room:closed', { code: room.code, reason: 'Closed by platform administrator' });
    io.in(room.code).socketsLeave(room.code);
  }
  return sendSuccess(res, { closed: true }, 'Room closed by admin');
}

export async function listAdminUsers(req, res) {
  const { page, limit, skip, search } = parseListQuery(req.query);
  const safeSearch = escapeRegex(search);
  const filter = search
    ? { $or: [{ name: { $regex: safeSearch, $options: 'i' } }, { email: { $regex: safeSearch, $options: 'i' } }] }
    : {};
  const [items, total] = await Promise.all([
    User.find(filter).select('-passwordHash').sort('-createdAt').skip(skip).limit(limit).lean(),
    User.countDocuments(filter),
  ]);
  return sendSuccess(res, {
    items,
    page,
    limit,
    total,
    totalPages: Math.max(1, Math.ceil(total / limit)),
  });
}

export async function toggleBanUser(req, res) {
  const user = await User.findById(req.params.id).select('-passwordHash');
  if (!user) throw new AppError(404, 'USER_NOT_FOUND', 'User not found');
  if (String(user._id) === String(req.user.id)) {
    throw new AppError(400, 'INVALID_ACTION', 'Cannot ban your own admin account');
  }
  user.isBanned = typeof req.body?.isBanned === 'boolean' ? req.body.isBanned : !user.isBanned;
  await user.save();
  return sendSuccess(res, { user }, user.isBanned ? 'User banned' : 'User unbanned');
}

export async function getPlatformStats(_req, res) {
  const [totalUsers, activeRooms, totalRooms, totalTracks, totalPlays, minuteAgg] = await Promise.all([
    User.countDocuments(),
    Room.countDocuments({ status: 'ACTIVE' }),
    Room.countDocuments(),
    Track.countDocuments({ isActive: true }),
    RoomHistory.countDocuments(),
    User.aggregate([{ $group: { _id: null, totalMinutes: { $sum: '$stats.minutesListened' } } }]),
  ]);

  return sendSuccess(res, {
    totalUsers,
    activeRooms,
    totalRooms,
    totalTracks,
    totalPlays,
    totalMinutesListened: Math.round((minuteAgg[0]?.totalMinutes || 0) * 10) / 10,
  });
}
