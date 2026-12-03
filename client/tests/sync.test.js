import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeMedianOffsetFromSamples,
  serverNowEst,
  setClockOffsetForTest,
} from '../src/sync/clock.js';
import {
  computeExpectedPositionMs,
  evaluateDriftCorrection,
} from '../src/sync/driftLoop.js';

test('Clock sync keeps 3 lowest-RTT samples and computes median offset', () => {
  const samples = [
    { rtt: 320, offset: 500 },
    { rtt: 40, offset: 1318 },
    { rtt: 28, offset: 1310 },
    { rtt: 52, offset: 1325 },
    { rtt: 190, offset: 1450 },
    { rtt: 95, offset: 1290 },
  ];
  // 3 lowest RTTs: 28 (1310), 40 (1318), 52 (1325) -> median = 1318
  const median = computeMedianOffsetFromSamples(samples);
  assert.equal(median, 1318);
});

test('serverNowEst compensates skewed device clocks', () => {
  setClockOffsetForTest(-42);
  const before = Date.now();
  const est = serverNowEst();
  const after = Date.now();
  assert.ok(est >= before - 42 && est <= after - 42);
  setClockOffsetForTest(0);
});

test('Expected playback position tracks elapsed server time when playing and stays fixed when paused', () => {
  const statePlaying = {
    trackId: 't1',
    isPlaying: true,
    positionMs: 30000,
    updatedAtServer: 1764751200000,
  };
  assert.equal(computeExpectedPositionMs(statePlaying, 1764751206000), 36000);

  const statePaused = {
    trackId: 't1',
    isPlaying: false,
    positionMs: 130000,
    updatedAtServer: 1764751200000,
  };
  assert.equal(computeExpectedPositionMs(statePaused, 1764751206000), 130000);
});

test('Drift correction enforces exact PS06 thresholds (>500ms seek, >60ms soft 0.97/1.03, else 1.0)', () => {
  assert.deepEqual(evaluateDriftCorrection(520), { mode: 'HARD_SEEK', rate: 1.0 });
  assert.deepEqual(evaluateDriftCorrection(-650), { mode: 'HARD_SEEK', rate: 1.0 });

  // Dev scenario from PDF page 6: +180 ms drift -> rate 0.97
  assert.deepEqual(evaluateDriftCorrection(180), { mode: 'SOFT_RATE', rate: 0.97 });
  // Negative drift -> speed up 1.03
  assert.deepEqual(evaluateDriftCorrection(-140), { mode: 'SOFT_RATE', rate: 1.03 });

  // Within <= 60 ms -> 1.0
  assert.deepEqual(evaluateDriftCorrection(42), { mode: 'IN_SYNC', rate: 1.0 });
  assert.deepEqual(evaluateDriftCorrection(-60), { mode: 'IN_SYNC', rate: 1.0 });
  assert.deepEqual(evaluateDriftCorrection(60), { mode: 'IN_SYNC', rate: 1.0 });
  assert.deepEqual(evaluateDriftCorrection(61), { mode: 'SOFT_RATE', rate: 0.97 });
  assert.deepEqual(evaluateDriftCorrection(500), { mode: 'SOFT_RATE', rate: 0.97 });
  assert.deepEqual(evaluateDriftCorrection(501), { mode: 'HARD_SEEK', rate: 1.0 });
});
