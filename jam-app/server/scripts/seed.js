import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import bcrypt from 'bcrypt';
import mongoose from 'mongoose';
import { connectDB } from '../src/config/db.js';
import { User } from '../src/models/User.js';
import { Track } from '../src/models/Track.js';
import { Room } from '../src/models/Room.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

async function runSeed() {
  await connectDB();
  console.log('Connected to MongoDB for seeding...');

  const tracksPath = path.join(__dirname, 'seededTracks.json');
  const rawTracks = JSON.parse(fs.readFileSync(tracksPath, 'utf-8'));

  // Upsert demo accounts for all roles (Admin, Host/Ishaan, Tanya, Dev, Riya)
  const demoAccounts = [
    { name: 'Admin Demo', email: 'admin@demo.com', pass: 'Admin@123', role: 'ADMIN' },
    { name: 'Ishaan (Host)', email: 'ishaan@demo.com', pass: 'Demo@123', role: 'USER' },
    { name: 'Tanya (DJ)', email: 'tanya@demo.com', pass: 'Demo@123', role: 'USER' },
    { name: 'Dev (Listener)', email: 'dev@demo.com', pass: 'Demo@123', role: 'USER' },
    { name: 'Riya (Listener)', email: 'riya@demo.com', pass: 'Demo@123', role: 'USER' },
  ];

  const userMap = new Map();
  for (const acc of demoAccounts) {
    let user = await User.findOne({ email: acc.email });
    if (!user) {
      const passwordHash = await bcrypt.hash(acc.pass, 10);
      user = await User.create({
        name: acc.name,
        email: acc.email,
        passwordHash,
        role: acc.role,
        stats: { minutesListened: 42, tracksPlayed: 14 },
      });
    }
    userMap.set(acc.email, user);
  }

  const adminUser = userMap.get('admin@demo.com');
  const ishaanUser = userMap.get('ishaan@demo.com');
  const tanyaUser = userMap.get('tanya@demo.com');

  let insertedTracks = 0;
  for (const item of rawTracks) {
    const exists = await Track.findOne({ audioUrl: item.audioUrl });
    if (!exists) {
      await Track.create({
        ...item,
        uploadedBy: adminUser._id,
        roomId: null,
        isActive: true,
      });
      insertedTracks += 1;
    }
  }

  const allTracks = await Track.find({ isActive: true, roomId: null }).limit(6).lean();

  // Seed a public demo room if none exists
  let publicRoom = await Room.findOne({ code: 'PULSE1' });
  if (!publicRoom && allTracks.length >= 3) {
    publicRoom = await Room.create({
      code: 'PULSE1',
      name: 'Midnight Lo-fi & Chill',
      visibility: 'PUBLIC',
      hostId: ishaanUser._id,
      settings: { whoCanAdd: 'ALL', skipThresholdPct: 60 },
      members: [
        { userId: ishaanUser._id, role: 'HOST', isOnline: false },
        { userId: tanyaUser._id, role: 'DJ', isOnline: false },
      ],
      playback: {
        trackId: allTracks[0]._id,
        addedBy: ishaanUser._id,
        addedByName: ishaanUser.name,
        isPlaying: false,
        positionMs: 0,
        updatedAtServer: Date.now(),
        version: 1,
      },
      queue: allTracks.slice(1, 4).map((t) => ({
        trackId: t._id,
        addedBy: tanyaUser._id,
        addedByName: tanyaUser.name,
        votes: [ishaanUser._id],
        addedAt: new Date(),
      })),
    });
  }

  console.log(`Seed complete: ${insertedTracks} new tracks inserted (total catalog: ${await Track.countDocuments()}).`);
  console.log('Demo credentials:');
  console.log('  Admin   : admin@demo.com  / Admin@123');
  console.log('  Host    : ishaan@demo.com / Demo@123');
  console.log('  DJ/User : tanya@demo.com  / Demo@123');
  console.log('  Listener: dev@demo.com    / Demo@123');
  console.log('  Listener: riya@demo.com   / Demo@123');

  await mongoose.disconnect();
}

runSeed().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
