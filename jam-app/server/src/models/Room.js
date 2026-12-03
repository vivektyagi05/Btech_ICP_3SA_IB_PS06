import mongoose from 'mongoose';

const memberSubSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    guestName: { type: String, default: '' },
    isGuest: { type: Boolean, default: false },
    role: { type: String, enum: ['HOST', 'DJ', 'LISTENER'], default: 'LISTENER' },
    joinedAt: { type: Date, default: Date.now },
    isOnline: { type: Boolean, default: true },
    isMuted: { type: Boolean, default: false },
  },
  { _id: false }
);

const queueItemSubSchema = new mongoose.Schema({
  trackId: { type: mongoose.Schema.Types.ObjectId, ref: 'Track', required: true },
  addedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  addedByName: { type: String, default: '' },
  votes: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
  addedAt: { type: Date, default: Date.now },
});

const playbackSubSchema = new mongoose.Schema(
  {
    trackId: { type: mongoose.Schema.Types.ObjectId, ref: 'Track', default: null },
    addedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    addedByName: { type: String, default: '' },
    isPlaying: { type: Boolean, default: false },
    positionMs: { type: Number, default: 0, min: 0 },
    updatedAtServer: { type: Number, default: () => Date.now() },
    version: { type: Number, default: 1, min: 1 },
  },
  { _id: false }
);

const roomSchema = new mongoose.Schema(
  {
    code: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true,
      index: true,
    },
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 80 },
    coverUrl: {
      type: String,
      default: 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?auto=format&fit=crop&w=600&q=80',
    },
    hostId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    visibility: { type: String, enum: ['PUBLIC', 'PRIVATE'], default: 'PUBLIC', index: true },
    settings: {
      whoCanAdd: { type: String, enum: ['ALL', 'DJ_ONLY', 'HOST_ONLY'], default: 'ALL' },
      skipThresholdPct: { type: Number, default: 60, min: 10, max: 100 },
    },
    members: { type: [memberSubSchema], default: [] },
    bans: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
    playback: { type: playbackSubSchema, default: () => ({}) },
    queue: { type: [queueItemSubSchema], default: [] },
    queueVersion: { type: Number, default: 1, min: 1 },
    skipVotes: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
    status: { type: String, enum: ['ACTIVE', 'CLOSED'], default: 'ACTIVE', index: true },
    emptySince: { type: Date, default: null },
  },
  { timestamps: true }
);

export const Room = mongoose.model('Room', roomSchema);
