import mongoose from 'mongoose';

const messageSchema = new mongoose.Schema(
  {
    roomId: { type: mongoose.Schema.Types.ObjectId, ref: 'Room', required: true, index: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    senderName: { type: String, required: true, trim: true },
    senderRole: { type: String, enum: ['HOST', 'DJ', 'LISTENER'], default: 'LISTENER' },
    text: { type: String, required: true, maxlength: 500 },
    at: { type: Date, default: Date.now },
  },
  { timestamps: false }
);

// 7-day TTL index (604800 seconds) per PS06 Section 11
messageSchema.index({ at: 1 }, { expireAfterSeconds: 604800 });

export const Message = mongoose.model('Message', messageSchema);
