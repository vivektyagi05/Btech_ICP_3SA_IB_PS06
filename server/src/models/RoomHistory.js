import mongoose from 'mongoose';

const roomHistorySchema = new mongoose.Schema(
  {
    roomId: { type: mongoose.Schema.Types.ObjectId, ref: 'Room', required: true, index: true },
    trackId: { type: mongoose.Schema.Types.ObjectId, ref: 'Track', required: true },
    addedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    startedAt: { type: Date, default: Date.now, index: true },
    skipped: { type: Boolean, default: false },
  },
  { timestamps: false, collection: 'roomhistory' }
);

export const RoomHistory = mongoose.model('RoomHistory', roomHistorySchema);
