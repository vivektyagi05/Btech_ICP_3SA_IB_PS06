import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import request from 'supertest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { io as ClientIO } from 'socket.io-client';
import { createApp } from '../src/app.js';
import { initSocketServer } from '../src/realtime/index.js';
import { Track } from '../src/models/Track.js';
import { User } from '../src/models/User.js';

let mongod;
let app;
let httpServer;
let ioServer;
let baseUrl;

function connectClient(token) {
  return new Promise((resolve, reject) => {
    const sock = ClientIO(baseUrl, {
      auth: { token },
      transports: ['websocket'],
      forceNew: true,
    });
    sock.once('connect', () => resolve(sock));
    sock.once('connect_error', reject);
  });
}

function emitAck(socket, event, payload) {
  return new Promise((resolve) => {
    socket.emit(event, payload, resolve);
  });
}

test.before(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  app = createApp();
  httpServer = http.createServer(app);
  ioServer = initSocketServer(httpServer);
  app.set('io', ioServer);
  await new Promise((resolve) => httpServer.listen(0, resolve));
  const { port } = httpServer.address();
  baseUrl = `http://127.0.0.1:${port}`;
});

test.after(async () => {
  if (ioServer) ioServer.close();
  if (httpServer) httpServer.closeAllConnections?.();
  if (httpServer) httpServer.close();
  await new Promise((r) => setTimeout(r, 150));
  await mongoose.disconnect();
  if (mongod) await mongod.stop();
});

test('End-to-End PS06 Demo Scenario over real Socket.io + MongoDB', async () => {
  // Reject unauthenticated socket connection
  await assert.rejects(() => connectClient('bad_token'));

  const registerUser = async (name, email) => {
    const res = await request(app).post('/api/v1/auth/register').send({
      name,
      email,
      password: 'Password123',
    });
    return res.body.data;
  };

  const ishaan = await registerUser('Ishaan', 'ishaan.sync@test.com');
  const tanya = await registerUser('Tanya', 'tanya.sync@test.com');
  const dev = await registerUser('Dev', 'dev.sync@test.com');
  const riya = await registerUser('Riya', 'riya.sync@test.com');

  const uploader = await User.findById(ishaan.user.id);
  const tracks = await Track.insertMany([1, 2, 3, 4].map((n) => ({
    title: `Track ${n}`,
    artist: `Artist ${n}`,
    genre: 'Lo-fi',
    moods: ['chill'],
    durationMs: 240000,
    audioUrl: `https://archive.org/download/demo/track-${n}.mp3`,
    coverUrl: 'https://example.com/cover.jpg',
    source: 'FMA',
    licence: 'CC BY 4.0',
    attribution: `Artist ${n} — CC BY 4.0`,
    uploadedBy: uploader._id,
  })));

  // 1. Ishaan creates room "Late Night Lo-fi"
  const roomRes = await request(app)
    .post('/api/v1/rooms')
    .set('Authorization', `Bearer ${ishaan.accessToken}`)
    .send({ name: 'Late Night Lo-fi', visibility: 'PRIVATE' });
  const code = roomRes.body.data.room.code;

  // 2. Connect Ishaan, Tanya, Dev sockets & join room
  const sIshaan = await connectClient(ishaan.accessToken);
  const sTanya = await connectClient(tanya.accessToken);
  const sDev = await connectClient(dev.accessToken);

  try {
    await emitAck(sIshaan, 'room:join', { code });
    await emitAck(sTanya, 'room:join', { code });
    await emitAck(sDev, 'room:join', { code });

    // 3. 6 time:ping samples work
    for (let i = 0; i < 6; i += 1) {
      const pong = await emitAck(sDev, 'time:ping', { t0: Date.now() });
      assert.equal(typeof pong.serverNow, 'number');
    }

    // 4. Ishaan plays Track 1 -> Dev receives playback:state
    const devGotPlay = new Promise((resolve) => sDev.once('playback:state', resolve));
    const playAck = await emitAck(sIshaan, 'playback:command', {
      code,
      action: 'PLAY',
      trackId: String(tracks[0]._id),
    });
    assert.equal(playAck.ok, true);
    const playState = await devGotPlay;
    assert.equal(playState.isPlaying, true);
    assert.equal(playState.trackId, String(tracks[0]._id));

    // 5. Listener Dev cannot pause
    const devPauseAck = await emitAck(sDev, 'playback:command', { code, action: 'PAUSE' });
    assert.equal(devPauseAck.ok, false);

    // 6. Tanya adds 3 songs; Dev upvotes 3rd -> moves to top
    await emitAck(sTanya, 'queue:add', { code, trackId: String(tracks[1]._id) });
    await emitAck(sTanya, 'queue:add', { code, trackId: String(tracks[2]._id) });
    await emitAck(sTanya, 'queue:add', { code, trackId: String(tracks[3]._id) });

    const snapBeforeVote = await request(app)
      .get(`/api/v1/rooms/${code}`)
      .set('Authorization', `Bearer ${dev.accessToken}`);
    const thirdItemId = snapBeforeVote.body.data.queue[2]._id;

    const queuePromise = new Promise((resolve) => sIshaan.once('queue:updated', resolve));
    await emitAck(sDev, 'queue:vote', { code, itemId: thirdItemId });
    const updatedQueue = await queuePromise;
    assert.equal(updatedQueue.queue[0]._id, thirdItemId);
    assert.equal(updatedQueue.queue[0].votes.length, 1);

    // 7. Ishaan grants Tanya DJ; Tanya seeks to 2:10 (130000 ms)
    await request(app)
      .patch(`/api/v1/rooms/${code}/members/${tanya.user.id}/role`)
      .set('Authorization', `Bearer ${ishaan.accessToken}`)
      .send({ role: 'DJ' });

    const seekStatePromise = new Promise((resolve) => sDev.once('playback:state', resolve));
    const seekAck = await emitAck(sTanya, 'playback:command', {
      code,
      action: 'SEEK',
      positionMs: 130000,
    });
    assert.equal(seekAck.ok, true);
    const seekState = await seekStatePromise;
    assert.equal(seekState.positionMs, 130000);

    // 8. Riya joins mid-song -> snapshot shows active track & positionMs >= 130000
    const sRiya = await connectClient(riya.accessToken);
    const riyaSnap = await emitAck(sRiya, 'room:join', { code });
    assert.equal(riyaSnap.ok, true);
    assert.equal(riyaSnap.snapshot.playback.isPlaying, true);
    assert.equal(riyaSnap.snapshot.playback.positionMs, 130000);

    // 9. 3 of 4 members vote to skip (60% threshold -> needed = 3)
    const nextTrackPromise = new Promise((resolve) => sIshaan.once('playback:state', resolve));
    await emitAck(sDev, 'skip:vote', { code });
    await emitAck(sTanya, 'skip:vote', { code });
    await emitAck(sRiya, 'skip:vote', { code });
    const skippedState = await nextTrackPromise;
    assert.equal(skippedState.trackId, String(tracks[3]._id));
    assert.equal(skippedState.positionMs, 0);

    // Room history records played tracks
    const histRes = await request(app)
      .get(`/api/v1/rooms/${code}/history`)
      .set('Authorization', `Bearer ${ishaan.accessToken}`);
    assert.equal(histRes.status, 200);
    assert.equal(histRes.body.data.items.length, 2);

    // 10. Toggle queue vote removes duplicate vote cleanly
    const voteItemId = updatedQueue.queue[1]._id;
    await emitAck(sDev, 'queue:vote', { code, itemId: voteItemId });
    await emitAck(sDev, 'queue:vote', { code, itemId: voteItemId });
    const afterToggle = await request(app)
      .get(`/api/v1/rooms/${code}`)
      .set('Authorization', `Bearer ${dev.accessToken}`);
    const toggledItem = afterToggle.body.data.queue.find((q) => q._id === voteItemId);
    assert.equal(toggledItem.votes.length, 0);

    // 11. Chat sanitization + Host mute enforcement
    const chatPromise = new Promise((resolve) => sIshaan.once('chat:message', resolve));
    const chatAck = await emitAck(sDev, 'chat:message', { code, text: '<b>hello</b>' });
    assert.equal(chatAck.ok, true);
    const chatMsg = await chatPromise;
    assert.equal(chatMsg.text, '&lt;b&gt;hello&lt;/b&gt;');

    await request(app)
      .patch(`/api/v1/rooms/${code}/members/${dev.user.id}/mute`)
      .set('Authorization', `Bearer ${ishaan.accessToken}`)
      .send({ isMuted: true });
    const mutedAck = await emitAck(sDev, 'chat:message', { code, text: 'blocked' });
    assert.equal(mutedAck.ok, false);
    assert.equal(mutedAck.error.code, 'MUTED');

    sRiya.disconnect();
  } finally {
    sIshaan.disconnect();
    sTanya.disconnect();
    sDev.disconnect();
  }
});
