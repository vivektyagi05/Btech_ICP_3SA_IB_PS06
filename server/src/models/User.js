import mongoose from 'mongoose';

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 60,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    passwordHash: {
      type: String,
      required: true,
    },
    role: {
      type: String,
      enum: ['USER', 'ADMIN'],
      default: 'USER',
    },
    avatarUrl: {
      type: String,
      default: '',
    },
    isBanned: {
      type: Boolean,
      default: false,
    },
    stats: {
      minutesListened: { type: Number, default: 0, min: 0 },
      tracksPlayed: { type: Number, default: 0, min: 0 },
      trackCounts: {
        type: Map,
        of: Number,
        default: () => new Map(),
      },
    },
  },
  { timestamps: true }
);

userSchema.methods.toPublicJSON = function toPublicJSON() {
  return {
    id: this._id.toString(),
    name: this.name,
    email: this.email,
    role: this.role,
    avatarUrl: this.avatarUrl,
    stats: {
      minutesListened: Math.round((this.stats?.minutesListened || 0) * 10) / 10,
      tracksPlayed: this.stats?.tracksPlayed || 0,
    },
    createdAt: this.createdAt,
  };
};

export const User = mongoose.model('User', userSchema);
