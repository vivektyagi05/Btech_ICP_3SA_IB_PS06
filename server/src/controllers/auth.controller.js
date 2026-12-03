import bcrypt from 'bcrypt';
import mongoose from 'mongoose';
import { z } from 'zod';
import { User } from '../models/User.js';
import { Room } from '../models/Room.js';
import { signAccessToken } from '../middlewares/auth.js';
import { AppError, sendSuccess } from '../utils/apiResponse.js';

export const registerSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(60),
  email: z.string().trim().email('Please provide a valid email').toLowerCase(),
  password: z.string().min(6, 'Password must be at least 6 characters').max(100),
});

export const loginSchema = z.object({
  email: z.string().trim().email('Valid email required').toLowerCase(),
  password: z.string().min(1, 'Password is required'),
});

export const guestJoinSchema = z.object({
  name: z.string().trim().min(2, 'Display name must be at least 2 characters').max(40),
  roomCode: z.string().trim().min(4).max(12).toUpperCase(),
});

export async function register(req, res) {
  const { name, email, password } = req.body;
  const existing = await User.findOne({ email });
  if (existing) {
    throw new AppError(409, 'EMAIL_EXISTS', 'An account with this email already exists');
  }

  const passwordHash = await bcrypt.hash(password, 10);
  const user = await User.create({ name, email, passwordHash, role: 'USER' });

  const accessToken = signAccessToken({ sub: user._id.toString(), role: user.role });
  return sendSuccess(
    res,
    { accessToken, user: user.toPublicJSON() },
    'Account created successfully',
    201
  );
}

export async function login(req, res) {
  const { email, password } = req.body;
  const user = await User.findOne({ email });
  if (!user) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
  }
  if (user.isBanned) {
    throw new AppError(403, 'ACCOUNT_BANNED', 'Your account has been banned by an administrator');
  }
  const ok = await bcrypt.compare(password, user.passwordHash);
  if (!ok) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
  }

  const accessToken = signAccessToken({ sub: user._id.toString(), role: user.role });
  return sendSuccess(res, { accessToken, user: user.toPublicJSON() }, 'Logged in successfully');
}

export async function logout(_req, res) {
  return sendSuccess(res, {}, 'Logged out successfully');
}

export async function me(req, res) {
  if (req.user.isGuest) {
    return sendSuccess(res, {
      user: {
        id: req.user.id,
        name: req.user.name,
        role: 'GUEST',
        isGuest: true,
        roomCode: req.user.roomCode,
      },
    });
  }
  const user = await User.findById(req.user.id);
  if (!user) throw new AppError(404, 'NOT_FOUND', 'User not found');
  return sendSuccess(res, { user: user.toPublicJSON() });
}

export async function guestJoin(req, res) {
  const { name, roomCode } = req.body;
  const room = await Room.findOne({ code: roomCode, status: 'ACTIVE' });
  if (!room) {
    throw new AppError(404, 'ROOM_NOT_FOUND', 'Active room not found for this code');
  }
  const guestId = new mongoose.Types.ObjectId().toString();
  const accessToken = signAccessToken(
    { sub: guestId, name, isGuest: true, roomCode },
    '12h'
  );
  return sendSuccess(
    res,
    {
      accessToken,
      user: { id: guestId, name, role: 'GUEST', isGuest: true, roomCode },
    },
    'Joined as guest',
    201
  );
}
