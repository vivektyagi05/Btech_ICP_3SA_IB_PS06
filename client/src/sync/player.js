import { computeExpectedPositionMs } from './driftLoop.js';

/**
 * Managed Audio Player for Synchronized Room Playback (PS06)
 *
 * Handles:
 * - Single shared HTMLAudioElement lifecycle
 * - Autoplay policy detection ("Tap to start listening")
 * - Audio start latency measurement (Hint 2)
 * - Buffering recovery resync
 * - 15-second next-track preloading (P1)
 * - Web Audio API AnalyserNode connection for P2 visualizer
 */
class SyncAudioPlayer {
  constructor() {
    this.audio = new Audio();
    this.audio.preload = 'auto';
    this.audio.crossOrigin = 'anonymous';

    this.preloadAudio = new Audio();
    this.preloadAudio.preload = 'auto';
    this.preloadAudio.crossOrigin = 'anonymous';
    this.preloadedTrackId = null;
    this.preloadedStreamUrls = new Map();

    this.currentTrackId = null;
    this.currentSrc = '';
    this.lastPlaybackState = null;
    this._applySeq = 0;
    this._wasBuffering = false;
    this.measuredStartLatencyMs = 0;
    this.hasMeasuredLatency = false;
    this.autoplayBlocked = false;

    this.audioCtx = null;
    this.analyser = null;
    this.sourceNode = null;

    this.onAutoplayChange = null;
    this.onBufferingChange = null;
    this.onAudioError = null;

    this._bindEvents();
  }

  _bindEvents() {
    this.audio.addEventListener('waiting', () => {
      this._wasBuffering = true;
      if (typeof this.onBufferingChange === 'function') this.onBufferingChange(true);
    });
    this.audio.addEventListener('playing', () => {
      const recovered = this._wasBuffering;
      this._wasBuffering = false;
      if (typeof this.onBufferingChange === 'function') this.onBufferingChange(false);
      if (recovered && this.lastPlaybackState?.isPlaying) {
        this.resyncToState(this.lastPlaybackState, 150);
      }
    });
    this.audio.addEventListener('canplay', () => {
      if (typeof this.onBufferingChange === 'function') this.onBufferingChange(false);
    });
    // Re-sync after buffering recovery (PS06 Section 12: "Device buffering for 3s -> hard seek")
    this.audio.addEventListener('stalled', () => {
      this._wasBuffering = true;
      if (typeof this.onBufferingChange === 'function') this.onBufferingChange(true);
    });
    this.audio.addEventListener('error', () => {
      this._wasBuffering = false;
      if (typeof this.onBufferingChange === 'function') this.onBufferingChange(false);
      if (this.currentSrc && typeof this.onAudioError === 'function') {
        this.onAudioError('Audio stream interrupted or failed to load');
      }
    });
  }

  setVolume(vol) {
    this.audio.volume = Math.max(0, Math.min(1, vol));
  }

  getAudioElement() {
    return this.audio;
  }

  initAnalyser() {
    try {
      if (!this.audioCtx) {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx) return null;
        this.audioCtx = new Ctx();
        this.analyser = this.audioCtx.createAnalyser();
        this.analyser.fftSize = 64;
        this.sourceNode = this.audioCtx.createMediaElementSource(this.audio);
        this.sourceNode.connect(this.analyser);
        this.analyser.connect(this.audioCtx.destination);
      }
      if (this.audioCtx.state === 'suspended') {
        this.audioCtx.resume().catch(() => {});
      }
      return this.analyser;
    } catch {
      return null;
    }
  }

  async _measureStartLatencyOnce() {
    if (this.hasMeasuredLatency) return;
    this.hasMeasuredLatency = true;
    const tPlay = performance.now();
    const startMediaTime = this.audio.currentTime;
    setTimeout(() => {
      if (!this.audio.paused) {
        const wallDelta = performance.now() - tPlay;
        const mediaDelta = (this.audio.currentTime - startMediaTime) * 1000;
        const gap = Math.max(0, Math.min(350, wallDelta - mediaDelta));
        this.measuredStartLatencyMs = Math.round(gap);
      }
    }, 800);
  }

  preloadNextTrack(trackId, streamUrl, expiresInSec = 3600) {
    if (!trackId || !streamUrl || this.preloadedTrackId === trackId) return;
    this.preloadedTrackId = trackId;
    this.preloadedStreamUrls.set(trackId, {
      url: streamUrl,
      expiresAt: Date.now() + Math.max(60, expiresInSec - 30) * 1000,
    });
    this.preloadAudio.src = streamUrl;
    this.preloadAudio.load();
  }

  getCachedStreamUrl(trackId) {
    const entry = this.preloadedStreamUrls.get(trackId);
    if (!entry) return '';
    if (Date.now() > entry.expiresAt) {
      this.preloadedStreamUrls.delete(trackId);
      return '';
    }
    return entry.url;
  }

  resyncToState(playbackState, thresholdMs = 150) {
    if (!playbackState || !playbackState.trackId || !this.audio.src) return;
    if (this.currentTrackId !== playbackState.trackId) return;
    const expectedMs = computeExpectedPositionMs(playbackState);
    const compensatedMs = expectedMs + (playbackState.isPlaying ? this.measuredStartLatencyMs : 0);
    const targetSec = Math.max(0, compensatedMs / 1000);
    if (Number.isFinite(targetSec) && Math.abs(this.audio.currentTime * 1000 - compensatedMs) > thresholdMs) {
      try {
        this.audio.currentTime = targetSec;
      } catch {
        // Ignore if metadata still loading
      }
    }
  }

  async applyServerPlaybackState(playbackState, streamUrl) {
    const seq = ++this._applySeq;
    this.lastPlaybackState = playbackState || null;

    if (!playbackState || !playbackState.trackId) {
      this.audio.pause();
      this.currentTrackId = null;
      this.currentSrc = '';
      this._wasBuffering = false;
      this._setAutoplayBlocked(false);
      return;
    }

    const trackChanged = this.currentTrackId !== playbackState.trackId;
    if (trackChanged && streamUrl) {
      this.currentTrackId = playbackState.trackId;
      this.currentSrc = streamUrl;
      this._wasBuffering = false;
      this.audio.src = streamUrl;
      this.audio.load();
      await this._waitForMetadata(4000);
      if (seq !== this._applySeq) return;
    }

    const expectedMs = computeExpectedPositionMs(playbackState);
    const compensatedMs = expectedMs + (playbackState.isPlaying ? this.measuredStartLatencyMs : 0);
    const targetSec = Math.max(0, compensatedMs / 1000);

    if (Number.isFinite(targetSec) && (trackChanged || Math.abs(this.audio.currentTime - targetSec) > 0.35)) {
      try {
        this.audio.currentTime = targetSec;
      } catch {
        // Ignore if metadata still loading
      }
    }

    if (playbackState.isPlaying) {
      try {
        await this.audio.play();
        if (seq !== this._applySeq) return;
        this._setAutoplayBlocked(false);
        this.initAnalyser();
        this._measureStartLatencyOnce();
      } catch (err) {
        if (seq !== this._applySeq) return;
        if (err?.name === 'NotAllowedError') {
          this._setAutoplayBlocked(true);
        }
      }
    } else {
      this.audio.pause();
      this.audio.playbackRate = 1.0;
      this._setAutoplayBlocked(false);
    }
  }

  async unlockFromUserGesture(playbackState) {
    try {
      this.initAnalyser();
      if (playbackState && playbackState.trackId) {
        const expectedMs = computeExpectedPositionMs(playbackState);
        const targetSec = Math.max(0, (expectedMs + this.measuredStartLatencyMs) / 1000);
        if (Number.isFinite(targetSec)) {
          this.audio.currentTime = targetSec;
        }
        if (playbackState.isPlaying) {
          await this.audio.play();
        }
      } else {
        await this.audio.play().catch(() => {});
        this.audio.pause();
      }
      this._setAutoplayBlocked(false);
      return true;
    } catch {
      return false;
    }
  }

  _setAutoplayBlocked(val) {
    if (this.autoplayBlocked !== val) {
      this.autoplayBlocked = val;
      if (typeof this.onAutoplayChange === 'function') {
        this.onAutoplayChange(val);
      }
    }
  }

  _waitForMetadata(timeoutMs = 3000) {
    if (this.audio.readyState >= 1) return Promise.resolve();
    return new Promise((resolve) => {
      const done = () => {
        clearTimeout(timer);
        this.audio.removeEventListener('loadedmetadata', done);
        this.audio.removeEventListener('error', done);
        resolve();
      };
      const timer = setTimeout(done, timeoutMs);
      this.audio.addEventListener('loadedmetadata', done);
      this.audio.addEventListener('error', done);
    });
  }

  reset() {
    this._applySeq += 1;
    this.lastPlaybackState = null;
    this._wasBuffering = false;
    this.audio.pause();
    this.audio.removeAttribute('src');
    this.audio.load();
    this.currentTrackId = null;
    this.currentSrc = '';
    this.preloadedTrackId = null;
    this.preloadedStreamUrls.clear();
    this._setAutoplayBlocked(false);
  }
}

export const syncPlayer = new SyncAudioPlayer();
