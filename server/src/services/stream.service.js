import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { env } from '../config/env.js';
import { UPLOAD_DIR } from '../middlewares/upload.js';
import { AppError } from '../utils/apiResponse.js';

/**
 * Creates a short-lived HMAC-signed stream path so audio URLs expire after STREAM_URL_TTL_SEC.
 */
export function buildSignedStreamUrl(trackId, userId = 'anon') {
  const exp = Math.floor(Date.now() / 1000) + env.streamUrlTtlSec;
  const payload = `${trackId}:${userId}:${exp}`;
  const sig = crypto
    .createHmac('sha256', env.streamSecret)
    .update(payload)
    .digest('hex');
  return `/api/v1/tracks/${trackId}/stream?uid=${encodeURIComponent(userId)}&exp=${exp}&sig=${sig}`;
}

export function verifySignedStreamQuery(trackId, query) {
  const { uid = 'anon', exp, sig } = query;
  if (!exp || !sig) return false;
  const expNum = Number(exp);
  if (!Number.isFinite(expNum) || expNum < Math.floor(Date.now() / 1000)) {
    return false;
  }
  const expectedSig = crypto
    .createHmac('sha256', env.streamSecret)
    .update(`${trackId}:${uid}:${expNum}`)
    .digest('hex');
  if (sig.length !== expectedSig.length) return false;
  return crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expectedSig));
}

/**
 * Streams a local uploaded file with HTTP Range (206 Partial Content) support,
 * or redirects to a verified licensed remote CDN/Jamendo URL.
 */
export function streamTrackMedia(req, res, track) {
  if (!track.licence || !track.licence.trim()) {
    throw new AppError(403, 'UNLICENSED_TRACK', 'Track cannot be played without stored licence metadata');
  }

  if (track.audioUrl.startsWith('local://')) {
    const filename = track.audioUrl.replace('local://', '');
    const resolved = path.resolve(UPLOAD_DIR, path.basename(filename));
    if (!fs.existsSync(resolved)) {
      throw new AppError(404, 'MEDIA_NOT_FOUND', 'Audio file not found on media server');
    }
    const stat = fs.statSync(resolved);
    const fileSize = stat.size;
    const range = req.headers.range;
    const ext = path.extname(resolved).toLowerCase();
    const mimeMap = {
      '.mp3': 'audio/mpeg',
      '.wav': 'audio/wav',
      '.ogg': 'audio/ogg',
      '.m4a': 'audio/mp4',
      '.aac': 'audio/aac',
      '.flac': 'audio/flac',
      '.webm': 'audio/webm',
    };
    const contentType = mimeMap[ext] || 'audio/mpeg';

    const pipeStream = (stream) => {
      res.on('close', () => {
        if (!stream.destroyed) stream.destroy();
      });
      stream.on('error', () => {
        if (!res.headersSent) res.status(500).end();
        else res.end();
      });
      return stream.pipe(res);
    };

    if (range) {
      const parts = range.replace(/bytes=/, '').split('-');
      const start = Number.parseInt(parts[0], 10);
      const end = parts[1] ? Number.parseInt(parts[1], 10) : fileSize - 1;
      if (Number.isNaN(start) || start >= fileSize || end >= fileSize || start > end) {
        res.status(416).set('Content-Range', `bytes */${fileSize}`);
        return res.end();
      }
      const chunkSize = end - start + 1;
      res.writeHead(206, {
        'Content-Range': `bytes ${start}-${end}/${fileSize}`,
        'Accept-Ranges': 'bytes',
        'Content-Length': chunkSize,
        'Content-Type': contentType,
        'Cache-Control': 'private, max-age=300',
      });
      return pipeStream(fs.createReadStream(resolved, { start, end }));
    }

    res.writeHead(200, {
      'Content-Length': fileSize,
      'Accept-Ranges': 'bytes',
      'Content-Type': contentType,
      'Cache-Control': 'private, max-age=300',
    });
    return pipeStream(fs.createReadStream(resolved));
  }

  // External licensed URL (e.g. Jamendo, FMA, Pixabay, Cloudinary signed URL)
  return res.redirect(302, track.audioUrl);
}
