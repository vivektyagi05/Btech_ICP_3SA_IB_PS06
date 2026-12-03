import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import request from 'supertest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createApp } from '../src/app.js';
import { initSocketServer } from '../src/realtime/index.js';
import { Track } from '../src/models/Track.js';
import { User } from '../src/models/User.js';

let mongod;
let app;
let httpServer;
let ioServer;

test.before(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  app = createApp();
  httpServer = http.createServer(app);
  ioServer = initSocketServer(httpServer);
  app.set('io', ioServer);
  await new Promise((resolve) => httpServer.listen(0, resolve));
});

test.after(async () => {
  if (ioServer) ioServer.close();
  if (httpServer) httpServer.closeAllConnections?.();
  if (httpServer) httpServer.close();
  await mongoose.disconnect();
  if (mongod) await mongod.stop();
});

test('Auth, Role Guards, Room Creation, Ban Rejoin Rejection, and Track Licence Enforcement', async () => {
  // 1. Register Host (Ishaan) & Listener (Dev)
  const regHost = await request(app).post('/api/v1/auth/register').send({
    name: 'Ishaan',
    email: 'ishaan@test.com',
    password: 'Password123',
  });
  assert.equal(regHost.status, 201);
  assert.equal(regHost.body.success, true);
  const hostToken = regHost.body.data.accessToken;

  // Duplicate email -> 409
  const dup = await request(app).post('/api/v1/auth/register').send({
    name: 'Ishaan2',
    email: 'ishaan@test.com',
    password: 'Password123',
  });
  assert.equal(dup.status, 409);

  // Wrong password -> 401
  const wrongPw = await request(app).post('/api/v1/auth/login').send({
    email: 'ishaan@test.com',
    password: 'wrong',
  });
  assert.equal(wrongPw.status, 401);

  // Protected route without token -> 401
  const unauth = await request(app).get('/api/v1/users/me/stats');
  assert.equal(unauth.status, 401);

  const regListener = await request(app).post('/api/v1/auth/register').send({
    name: 'Dev',
    email: 'dev@test.com',
    password: 'Password123',
  });
  const devToken = regListener.body.data.accessToken;
  const devId = regListener.body.data.user.id;

  // Non-admin cannot access admin endpoints -> 403
  const adminAttempt = await request(app)
    .get('/api/v1/admin/stats')
    .set('Authorization', `Bearer ${hostToken}`);
  assert.equal(adminAttempt.status, 403);

  // Seed a licensed track
  const adminUser = await User.create({
    name: 'Admin',
    email: 'admin@test.com',
    passwordHash: 'hash',
    role: 'ADMIN',
  });
  const track = await Track.create({
    title: 'Midnight Study',
    artist: 'Lo-fi Artist',
    genre: 'Lo-fi',
    moods: ['chill'],
    durationMs: 180000,
    audioUrl: 'https://archive.org/download/example/test.mp3',
    coverUrl: 'https://example.com/cover.jpg',
    source: 'FMA',
    licence: 'CC BY 4.0',
    attribution: 'Lo-fi Artist — CC BY 4.0',
    uploadedBy: adminUser._id,
  });

  // Track library search works
  const libRes = await request(app)
    .get('/api/v1/tracks?search=Midnight')
    .set('Authorization', `Bearer ${hostToken}`);
  assert.equal(libRes.status, 200);
  assert.equal(libRes.body.data.items.length, 1);

  // Signed stream token works
  const tokRes = await request(app)
    .get(`/api/v1/tracks/${track._id}/stream-token`)
    .set('Authorization', `Bearer ${hostToken}`);
  assert.equal(tokRes.status, 200);
  assert.ok(tokRes.body.data.streamUrl.includes('sig='));

  // 2. Create private room
  const createRoom = await request(app)
    .post('/api/v1/rooms')
    .set('Authorization', `Bearer ${hostToken}`)
    .send({ name: 'Late Night Lo-fi', visibility: 'PRIVATE' });
  assert.equal(createRoom.status, 201);
  const code = createRoom.body.data.room.code;

  // Private room is NOT leaked in public directory
  const pubDir = await request(app).get('/api/v1/rooms/public');
  assert.equal(pubDir.status, 200);
  assert.equal(pubDir.body.data.items.some((r) => r.code === code), false);

  // Listener joins room
  const joinRes = await request(app)
    .post(`/api/v1/rooms/${code}/join`)
    .set('Authorization', `Bearer ${devToken}`);
  assert.equal(joinRes.status, 200);
  assert.equal(joinRes.body.data.myRole, 'LISTENER');

  // Listener CANNOT change room settings -> 403
  const settingsFail = await request(app)
    .patch(`/api/v1/rooms/${code}/settings`)
    .set('Authorization', `Bearer ${devToken}`)
    .send({ skipThresholdPct: 80 });
  assert.equal(settingsFail.status, 403);

  // Host grants DJ to Dev
  const makeDj = await request(app)
    .patch(`/api/v1/rooms/${code}/members/${devId}/role`)
    .set('Authorization', `Bearer ${hostToken}`)
    .send({ role: 'DJ' });
  assert.equal(makeDj.status, 200);

  // Host bans Dev -> Dev cannot rejoin -> 403
  const banRes = await request(app)
    .post(`/api/v1/rooms/${code}/members/${devId}/ban`)
    .set('Authorization', `Bearer ${hostToken}`);
  assert.equal(banRes.status, 200);

  const rejoinBlocked = await request(app)
    .post(`/api/v1/rooms/${code}/join`)
    .set('Authorization', `Bearer ${devToken}`);
  assert.equal(rejoinBlocked.status, 403);

  // Regex special chars & mood search do not throw 500
  const regexSearch = await request(app)
    .get('/api/v1/tracks?search=(Midnight')
    .set('Authorization', `Bearer ${hostToken}`);
  assert.equal(regexSearch.status, 200);

  const moodSearch = await request(app)
    .get('/api/v1/tracks?search=chill')
    .set('Authorization', `Bearer ${hostToken}`);
  assert.equal(moodSearch.status, 200);
  assert.equal(moodSearch.body.data.items.length, 1);

  // Guest scoped to room `code` cannot access another room
  const secondRoom = await request(app)
    .post('/api/v1/rooms')
    .set('Authorization', `Bearer ${hostToken}`)
    .send({ name: 'Second Room', visibility: 'PUBLIC' });
  const secondCode = secondRoom.body.data.room.code;

  const guestRes = await request(app).post('/api/v1/auth/guest').send({
    name: 'GuestRiya',
    roomCode: code,
  });
  assert.equal(guestRes.status, 201);
  const guestToken = guestRes.body.data.accessToken;

  const crossRoom = await request(app)
    .get(`/api/v1/rooms/${secondCode}`)
    .set('Authorization', `Bearer ${guestToken}`);
  assert.equal(crossRoom.status, 403);

  // Admin upload + HTTP Range streaming (206 Partial Content) + licence check
  const adminLogin = await User.findById(adminUser._id);
  const adminTokenRes = await import('../src/middlewares/auth.js');
  const adminToken = adminTokenRes.signAccessToken({
    sub: adminLogin._id.toString(),
    role: 'ADMIN',
  });

  const fakeWav = Buffer.concat([
    Buffer.from('RIFF'),
    Buffer.from([36, 0, 0, 0]),
    Buffer.from('WAVEfmt '),
    Buffer.from([16, 0, 0, 0, 1, 0, 1, 0, 68, 172, 0, 0, 136, 88, 1, 0, 2, 0, 16, 0]),
    Buffer.from('data'),
    Buffer.from([8, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]),
  ]);

  const missingLic = await request(app)
    .post('/api/v1/admin/tracks')
    .set('Authorization', `Bearer ${adminToken}`)
    .field('title', 'No Licence Track')
    .attach('audio', fakeWav, { filename: 'nolic.wav', contentType: 'audio/wav' });
  assert.equal(missingLic.status, 400);

  const uploadOk = await request(app)
    .post('/api/v1/admin/tracks')
    .set('Authorization', `Bearer ${adminToken}`)
    .field('title', 'Range Test Audio')
    .field('artist', 'Tester')
    .field('genre', 'Ambient')
    .field('licence', 'CC BY 4.0')
    .attach('audio', fakeWav, { filename: 'range.wav', contentType: 'audio/wav' });
  assert.equal(uploadOk.status, 201);
  const uploadedId = uploadOk.body.data.track._id;

  const signedTok = await request(app)
    .get(`/api/v1/tracks/${uploadedId}/stream-token`)
    .set('Authorization', `Bearer ${hostToken}`);
  assert.equal(signedTok.status, 200);

  const rangeRes = await request(app)
    .get(signedTok.body.data.streamUrl)
    .set('Range', 'bytes=0-15');
  assert.equal(rangeRes.status, 206);
  assert.equal(rangeRes.headers['content-range'], `bytes 0-15/${fakeWav.length}`);

  // Clean up uploaded test track file
  await request(app)
    .delete(`/api/v1/admin/tracks/${uploadedId}`)
    .set('Authorization', `Bearer ${adminToken}`);
  const fs = await import('fs');
  const path = await import('path');
  const { UPLOAD_DIR } = await import('../src/middlewares/upload.js');
  const localName = uploadOk.body.data.track.audioUrl.replace('local://', '');
  const localPath = path.default.resolve(UPLOAD_DIR, localName);
  if (fs.default.existsSync(localPath)) fs.default.unlinkSync(localPath);
});
