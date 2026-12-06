import mongoose from 'mongoose';

const trackSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 140, index: true },
    artist: { type: String, required: true, trim: true, maxlength: 120, index: true },
    album: { type: String, trim: true, maxlength: 140, default: 'Single' },
    genre: { type: String, required: true, trim: true, maxlength: 60, index: true },
    moods: { type: [String], default: [], index: true },
    durationMs: { type: Number, required: true, min: 1000 },
    audioUrl: { type: String, required: true, trim: true },
    coverUrl: { type: String, required: true, trim: true },
    source: {
      type: String,
      enum: ['JAMENDO', 'FMA', 'PIXABAY', 'OWN'],
      required: true,
    },
    licence: { type: String, required: true, trim: true },
    attribution: { type: String, required: true, trim: true },
    uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    roomId: { type: mongoose.Schema.Types.ObjectId, ref: 'Room', default: null, index: true },
    isActive: { type: Boolean, default: true, index: true },
  },
  { timestamps: true }
);

trackSchema.index({ title: 'text', artist: 'text', album: 'text', genre: 'text' });

export const Track = mongoose.model('Track', trackSchema);
