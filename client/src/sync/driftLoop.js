import { serverNowEst } from './clock.js';

/**
 * Computes expected authoritative playback position in milliseconds.
 */
export function computeExpectedPositionMs(state, nowEst = serverNowEst()) {
  if (!state || !state.trackId) return 0;
  if (!state.isPlaying) {
    return Math.max(0, state.positionMs || 0);
  }
  const elapsed = nowEst - (state.updatedAtServer || nowEst);
  return Math.max(0, (state.positionMs || 0) + elapsed);
}

/**
 * Evaluates exact PS06 Section 10 drift correction thresholds:
 * - |drift| > 500 ms -> Hard seek
 * - |drift| > 60 ms  -> Soft playbackRate nudge (0.97 if ahead, 1.03 if behind)
 * - |drift| <= 60 ms -> Normal playbackRate 1.0
 */
export function evaluateDriftCorrection(driftMs) {
  const absDrift = Math.abs(driftMs);
  if (absDrift > 500) {
    return { mode: 'HARD_SEEK', rate: 1.0 };
  }
  if (absDrift > 60) {
    return { mode: 'SOFT_RATE', rate: driftMs > 0 ? 0.97 : 1.03 };
  }
  return { mode: 'IN_SYNC', rate: 1.0 };
}

/**
 * Runs the 1000ms drift correction loop against an HTMLAudioElement.
 */
export function startDriftLoop({
  getAudio,
  getPlaybackState,
  onDriftSample,
  intervalMs = 1000,
}) {
  const tick = () => {
    const audio = getAudio();
    const state = getPlaybackState();
    if (!audio || !state || !state.trackId) {
      if (typeof onDriftSample === 'function') {
        onDriftSample({ driftMs: 0, mode: 'IDLE', rate: 1.0, expectedMs: 0 });
      }
      return;
    }

    const expectedMs = computeExpectedPositionMs(state);

    if (!state.isPlaying) {
      if (audio.playbackRate !== 1.0) audio.playbackRate = 1.0;
      const driftMs = audio.currentTime * 1000 - expectedMs;
      if (Math.abs(driftMs) > 250 && Number.isFinite(expectedMs)) {
        audio.currentTime = expectedMs / 1000;
      }
      if (typeof onDriftSample === 'function') {
        onDriftSample({ driftMs: 0, mode: 'PAUSED', rate: 1.0, expectedMs });
      }
      return;
    }

    // Do not try to adjust playbackRate while audio is still loading metadata or paused by autoplay gate
    if (audio.readyState < 2 || audio.paused) {
      return;
    }

    const actualMs = audio.currentTime * 1000;
    const driftMs = actualMs - expectedMs;
    const action = evaluateDriftCorrection(driftMs);

    if (action.mode === 'HARD_SEEK') {
      const targetSec = Math.max(0, expectedMs / 1000);
      if (Number.isFinite(targetSec)) {
        audio.currentTime = targetSec;
      }
      audio.playbackRate = 1.0;
    } else if (action.mode === 'SOFT_RATE') {
      if (audio.playbackRate !== action.rate) {
        audio.playbackRate = action.rate;
      }
    } else if (audio.playbackRate !== 1.0) {
      audio.playbackRate = 1.0;
    }

    if (typeof onDriftSample === 'function') {
      onDriftSample({
        driftMs: Math.round(driftMs),
        mode: action.mode,
        rate: audio.playbackRate,
        expectedMs: Math.round(expectedMs),
      });
    }
  };

  const timerId = setInterval(tick, intervalMs);
  return () => clearInterval(timerId);
}
