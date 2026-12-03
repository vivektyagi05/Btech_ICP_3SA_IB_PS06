import test from 'node:test';
import assert from 'node:assert/strict';
import { sortQueueDeterministically } from '../src/services/queue.service.js';
import {
  calculateSkipNeeded,
  computeExpectedPositionMs,
} from '../src/services/playback.service.js';
import { selectNextHost } from '../src/services/room.manager.js';
import { sanitizeChatText } from '../src/utils/profanity.js';
import {
  buildSignedStreamUrl,
  verifySignedStreamQuery,
} from '../src/services/stream.service.js';
import { escapeRegex } from '../src/utils/apiResponse.js';

test('Deterministic queue ordering: votes desc, addedAt asc', () => {
  const items = [
    { _id: '3', votes: ['u1'], addedAt: new Date('2026-01-01T10:02:00Z') },
    { _id: '1', votes: ['u1', 'u2'], addedAt: new Date('2026-01-01T10:05:00Z') },
    { _id: '2', votes: ['u1'], addedAt: new Date('2026-01-01T10:00:00Z') },
  ];
  const sorted = sortQueueDeterministically(items);
  assert.deepEqual(
    sorted.map((i) => i._id),
    ['1', '2', '3']
  );
});

test('Vote-to-skip ceil threshold formula', () => {
  assert.equal(calculateSkipNeeded(4, 60), 3); // ceil(4 * 0.6) = 3
  assert.equal(calculateSkipNeeded(5, 50), 3); // ceil(5 * 0.5) = 3
  assert.equal(calculateSkipNeeded(1, 60), 1);
});

test('Host transfer prefers longest-present DJ, else longest-present listener', () => {
  const membersWithDj = [
    { userId: 'h1', role: 'HOST', isOnline: true, joinedAt: new Date(1000) },
    { userId: 'l1', role: 'LISTENER', isOnline: true, joinedAt: new Date(2000) },
    { userId: 'd2', role: 'DJ', isOnline: true, joinedAt: new Date(4000) },
    { userId: 'd1', role: 'DJ', isOnline: true, joinedAt: new Date(3000) },
  ];
  assert.equal(selectNextHost(membersWithDj, 'h1').userId, 'd1');

  const membersNoDj = [
    { userId: 'h1', role: 'HOST', isOnline: true, joinedAt: new Date(1000) },
    { userId: 'l2', role: 'LISTENER', isOnline: true, joinedAt: new Date(5000) },
    { userId: 'l1', role: 'LISTENER', isOnline: true, joinedAt: new Date(2000) },
  ];
  assert.equal(selectNextHost(membersNoDj, 'h1').userId, 'l1');
});

test('Chat sanitizer escapes HTML XSS and masks profanity', () => {
  const raw = '<script>alert("xss")</script> what the fuck';
  const safe = sanitizeChatText(raw);
  assert.ok(!safe.includes('<script>'));
  assert.ok(safe.includes('&lt;script&gt;'));
  assert.ok(!safe.toLowerCase().includes('fuck'));
  assert.ok(safe.includes('****'));
});

test('Signed stream URL verifies valid HMAC and rejects tampered or expired tokens', () => {
  const signed = buildSignedStreamUrl('track123', 'user456');
  const qs = new URLSearchParams(signed.split('?')[1]);
  const queryObj = Object.fromEntries(qs.entries());

  assert.equal(verifySignedStreamQuery('track123', queryObj), true);
  assert.equal(verifySignedStreamQuery('otherTrack', queryObj), false);
  assert.equal(verifySignedStreamQuery('track123', { ...queryObj, exp: '1000' }), false);
});

test('Server playback expected position calculation', () => {
  assert.equal(
    computeExpectedPositionMs(
      { trackId: 't1', isPlaying: true, positionMs: 12000, updatedAtServer: 50000 },
      54500
    ),
    16500
  );
  assert.equal(
    computeExpectedPositionMs(
      { trackId: 't1', isPlaying: false, positionMs: 12000, updatedAtServer: 50000 },
      54500
    ),
    12000
  );
});

test('escapeRegex escapes regex metacharacters safely', () => {
  assert.equal(escapeRegex('Silver Age (ft. Kid)+[1]?'), 'Silver Age \\(ft\\. Kid\\)\\+\\[1\\]\\?');
});
