import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

export const env = {
  port: Number(process.env.PORT) || 5001,
  mongoUri: (process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/spotifyJam').trim(),
  jwtSecret: (process.env.JWT_SECRET || 'dev_insecure_jwt_secret_change_in_prod').trim(),
  streamSecret: (
    process.env.STREAM_SECRET ||
    process.env.JWT_SECRET ||
    'dev_insecure_stream_secret'
  ).trim(),
  clientUrl: (process.env.CLIENT_URL || 'http://localhost:5173').trim(),
  jamendoClientId: (process.env.JAMENDO_CLIENT_ID || '').trim(),
  cloudinaryUrl: (process.env.CLOUDINARY_URL || '').trim(),
  streamUrlTtlSec: Number(process.env.STREAM_URL_TTL_SEC) || 3600,
  nodeEnv: (process.env.NODE_ENV || 'development').trim(),
};

export function getAllowedOrigins() {
  const configured = String(env.clientUrl || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  return new Set([
    ...configured,
    'http://localhost:5173',
    'http://127.0.0.1:5173',
    'http://localhost:4173',
    'http://127.0.0.1:4173',
  ]);
}
