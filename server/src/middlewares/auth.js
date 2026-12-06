import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { User } from '../models/User.js';
import { AppError } from '../utils/apiResponse.js';

export function signAccessToken(payload, expiresIn = '7d') {
  return jwt.sign(payload, env.jwtSecret, { expiresIn });
}

export async function resolveUserFromToken(token) {
  if (!token) return null;
  const decoded = jwt.verify(token, env.jwtSecret);
  if (decoded.isGuest) {
    return {
      id: decoded.sub,
      _id: decoded.sub,
      name: decoded.name,
      role: 'USER',
      isGuest: true,
      roomCode: decoded.roomCode,
    };
  }
  const user = await User.findById(decoded.sub).select('-passwordHash');
  if (!user) throw new AppError(401, 'UNAUTHORIZED', 'Account no longer exists');
  if (user.isBanned) throw new AppError(403, 'ACCOUNT_BANNED', 'Your account has been suspended');
  return {
    id: user._id.toString(),
    _id: user._id,
    name: user.name,
    email: user.email,
    role: user.role,
    avatarUrl: user.avatarUrl,
    isGuest: false,
  };
}

export async function authenticate(req, res, next) {
  try {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!token) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication token is required');
    }
    req.user = await resolveUserFromToken(token);
    next();
  } catch (err) {
    if (err instanceof AppError) return next(err);
    return next(new AppError(401, 'INVALID_TOKEN', 'Invalid or expired authentication token'));
  }
}

export async function optionalAuth(req, res, next) {
  try {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (token) {
      req.user = await resolveUserFromToken(token);
    }
    next();
  } catch {
    next();
  }
}

export function requireRegisteredUser(req, res, next) {
  if (!req.user || req.user.isGuest) {
    return next(new AppError(401, 'UNAUTHORIZED', 'Registered account required for this action'));
  }
  return next();
}

export function requireAdmin(req, res, next) {
  if (!req.user || req.user.isGuest || req.user.role !== 'ADMIN') {
    return next(new AppError(403, 'FORBIDDEN', 'Administrator privileges required'));
  }
  return next();
}
