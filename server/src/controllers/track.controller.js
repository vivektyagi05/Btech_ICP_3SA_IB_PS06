import fs from 'fs';
import { parseFile } from 'music-metadata';
import { v2 as cloudinary } from 'cloudinary';
import { Track } from '../models/Track.js';
import { Room } from '../models/Room.js';
import { env } from '../config/env.js';
import { AppError, escapeRegex, parseListQuery, sendSuccess } from '../utils/apiResponse.js';
import { resolveUserFromToken } from '../middlewares/auth.js';
import {
  buildSignedStreamUrl,
  streamTrackMedia,
  verifySignedStreamQuery,
} from '../services/stream.service.js';
import { findMember } from '../services/room.manager.js';

if (env.cloudinaryUrl) {
  cloudinary.config({ cloudinary_url: env.cloudinaryUrl });
}

const DEFAULT_COVER =
  'https://images.unsplash.com/photo-1470225620780-dba8ba36b745?auto=format&fit=crop&w=600&q=80';

export async function listTracks(req, res) {
  const { page, limit, skip, sort, search } = parseListQuery(req.query);
  const { genre, mood, roomCode } = req.query;

  const filter = {
    isActive: true,
    licence: { $exists: true, $ne: '' },
  };

  if (roomCode) {
    const room = await Room.findOne({ code: String(roomCode).toUpperCase(), status: 'ACTIVE' }).lean();
    if (room) {
      filter.$or = [{ roomId: null }, { roomId: room._id }];
    } else {
      filter.roomId = null;
    }
  } else {
    filter.roomId = null;
  }

  if (genre && genre !== 'ALL') {
    filter.genre = { $regex: `^${escapeRegex(String(genre).trim())}$`, $options: 'i' };
  }
  if (mood && mood !== 'ALL') {
    filter.moods = { $in: [new RegExp(`^${escapeRegex(String(mood).trim())}$`, 'i')] };
  }
  if (search) {
    const safeSearch = escapeRegex(search);
    filter.$and = [
      {
        $or: [
          { title: { $regex: safeSearch, $options: 'i' } },
          { artist: { $regex: safeSearch, $options: 'i' } },
          { album: { $regex: safeSearch, $options: 'i' } },
          { genre: { $regex: safeSearch, $options: 'i' } },
          { moods: { $regex: safeSearch, $options: 'i' } },
        ],
      },
    ];
  }

  const [items, total, genres, moods] = await Promise.all([
    Track.find(filter).sort(sort).skip(skip).limit(limit).lean(),
    Track.countDocuments(filter),
    Track.distinct('genre', { isActive: true, roomId: null }),
    Track.distinct('moods', { isActive: true, roomId: null }),
  ]);

  return sendSuccess(res, {
    items,
    genres: genres.sort(),
    moods: moods.filter(Boolean).sort(),
    page,
    limit,
    total,
    totalPages: Math.max(1, Math.ceil(total / limit)),
  });
}

export async function getStreamToken(req, res) {
  const track = await Track.findById(req.params.id).lean();
  if (!track || !track.isActive) {
    throw new AppError(404, 'TRACK_NOT_FOUND', 'Track not found');
  }
  if (!track.licence || !track.licence.trim()) {
    throw new AppError(403, 'UNLICENSED_TRACK', 'Track lacks required licence metadata');
  }

  if (track.roomId) {
    const room = await Room.findById(track.roomId).lean();
    if (!room || !findMember(room, req.user.id)) {
      throw new AppError(403, 'FORBIDDEN', 'Private room track access denied');
    }
  }

  const signedPath = buildSignedStreamUrl(track._id.toString(), req.user.id);
  return sendSuccess(res, {
    streamUrl: signedPath,
    expiresInSec: env.streamUrlTtlSec,
  });
}

export async function streamTrack(req, res) {
  const track = await Track.findById(req.params.id).lean();
  if (!track || !track.isActive) {
    throw new AppError(404, 'TRACK_NOT_FOUND', 'Track not found');
  }

  const hasValidSig = verifySignedStreamQuery(track._id.toString(), req.query);
  if (!hasValidSig) {
    const authHeader = req.headers.authorization || '';
    const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!bearer) {
      throw new AppError(401, 'UNAUTHORIZED', 'Valid signed stream token or Bearer auth required');
    }
    const user = await resolveUserFromToken(bearer).catch(() => null);
    if (!user) {
      throw new AppError(401, 'UNAUTHORIZED', 'Invalid stream authentication');
    }
    if (track.roomId) {
      const room = await Room.findById(track.roomId).lean();
      if (!room || !findMember(room, user.id)) {
        throw new AppError(403, 'FORBIDDEN', 'Not a member of the room owning this track');
      }
    }
  }

  return streamTrackMedia(req, res, track);
}

/**
 * Shared helper for both Admin global uploads and Host private room uploads.
 */
export async function processAudioUpload({ file, body, userId, roomId = null }) {
  if (!file) {
    throw new AppError(400, 'FILE_REQUIRED', 'An audio file is required');
  }
  const { title, artist, album, genre, moods, licence, attribution, source, coverUrl } = body;
  if (!licence || !String(licence).trim()) {
    fs.unlink(file.path, () => {});
    throw new AppError(400, 'LICENCE_REQUIRED', 'Licence metadata is mandatory for every track');
  }

  let extractedDurationMs = Number(body.durationMs) || 0;
  let parsedTitle = title;
  let parsedArtist = artist;
  let parsedAlbum = album;

  try {
    const metadata = await parseFile(file.path);
    if (metadata.format?.duration) {
      extractedDurationMs = Math.round(metadata.format.duration * 1000);
    }
    if (!parsedTitle && metadata.common?.title) parsedTitle = metadata.common.title;
    if (!parsedArtist && metadata.common?.artist) parsedArtist = metadata.common.artist;
    if (!parsedAlbum && metadata.common?.album) parsedAlbum = metadata.common.album;
  } catch {
    // Fallback to client-provided durationMs if container metadata cannot be parsed
  }

  if (!extractedDurationMs || extractedDurationMs < 1000) {
    extractedDurationMs = 180000; // safe 3m fallback only if metadata lacked duration
  }

  try {
    let audioUrl = `local://${file.filename}`;
    if (env.cloudinaryUrl) {
      const uploaded = await cloudinary.uploader.upload(file.path, {
        resource_type: 'video',
        folder: 'pulsejam/tracks',
      });
      audioUrl = uploaded.secure_url;
      fs.unlink(file.path, () => {});
    }

    const moodList = Array.isArray(moods)
      ? moods
      : String(moods || '')
          .split(',')
          .map((m) => m.trim())
          .filter(Boolean);

    const safeCover =
      coverUrl && /^https?:\/\//i.test(String(coverUrl).trim())
        ? String(coverUrl).trim()
        : DEFAULT_COVER;

    const track = await Track.create({
      title: String(parsedTitle || file.originalname.replace(/\.[^/.]+$/, '')).trim().slice(0, 140),
      artist: String(parsedArtist || 'Independent Artist').trim().slice(0, 120),
      album: String(parsedAlbum || 'Uploaded').trim().slice(0, 140),
      genre: String(genre || 'Electronic').trim().slice(0, 60),
      moods: moodList.length ? moodList : ['chill'],
      durationMs: extractedDurationMs,
      audioUrl,
      coverUrl: safeCover,
      source: ['JAMENDO', 'FMA', 'PIXABAY', 'OWN'].includes(source) ? source : 'OWN',
      licence: String(licence).trim(),
      attribution: String(attribution || `${parsedArtist || 'Artist'} — ${licence}`).trim(),
      uploadedBy: userId,
      roomId,
      isActive: true,
    });

    return track;
  } catch (err) {
    fs.unlink(file.path, () => {});
    throw err;
  }
}

export async function uploadRoomTrack(req, res) {
  const code = String(req.params.code).toUpperCase();
  const room = await Room.findOne({ code, status: 'ACTIVE' });
  if (!room) throw new AppError(404, 'ROOM_NOT_FOUND', 'Room not found');
  const member = findMember(room, req.user.id);
  if (!member || member.role !== 'HOST') {
    throw new AppError(403, 'FORBIDDEN', 'Only the room Host can upload to the room private library');
  }

  const track = await processAudioUpload({
    file: req.file,
    body: req.body,
    userId: req.user._id,
    roomId: room._id,
  });
  return sendSuccess(res, { track }, 'Track uploaded to private room library', 201);
}
