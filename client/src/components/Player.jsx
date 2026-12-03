import { useEffect, useState } from 'react';
import {
  Play,
  Pause,
  SkipForward,
  Volume2,
  VolumeX,
  ThumbsUp,
  Lock,
  Sparkles,
  Headphones,
} from 'lucide-react';
import { extractAlbumGlowColor, formatMs } from '../utils/formatTime.js';
import { computeExpectedPositionMs } from '../sync/driftLoop.js';
import { ReactionsOverlay, ReactionBar } from './ReactionsOverlay.jsx';
import { Visualizer } from './Visualizer.jsx';

export function Player({
  playback,
  myRole,
  userId,
  skipProgress,
  reactions,
  autoplayBlocked,
  isBuffering,
  onCommand,
  onSkipVote,
  onReact,
  onUnlockAudio,
  volume,
  onVolumeChange,
}) {
  const track = playback?.track;
  const canControl = myRole === 'HOST' || myRole === 'DJ';
  const [displayPosMs, setDisplayPosMs] = useState(0);
  const [glowColor, setGlowColor] = useState('#8B5CF6');
  const [seekingPos, setSeekingPos] = useState(null);

  useEffect(() => {
    let active = true;
    if (track?.coverUrl) {
      extractAlbumGlowColor(track.coverUrl).then((hex) => {
        if (active) setGlowColor(hex);
      });
    } else {
      setGlowColor('#8B5CF6');
    }
    return () => {
      active = false;
    };
  }, [track?.coverUrl]);

  useEffect(() => {
    const update = () => {
      if (!playback?.trackId) {
        setDisplayPosMs(0);
        return;
      }
      const pos = computeExpectedPositionMs(playback);
      const max = track?.durationMs || pos;
      setDisplayPosMs(Math.min(max, Math.max(0, pos)));
    };
    update();
    const id = setInterval(update, 150);
    return () => clearInterval(id);
  }, [playback, track?.durationMs]);

  const durationMs = track?.durationMs || 0;
  const effectivePos = seekingPos !== null ? seekingPos : displayPosMs;
  const hasVotedSkip = (skipProgress?.voters || []).includes(userId);

  return (
    <section className="relative overflow-clip rounded-3xl border border-white/10 bg-[#15151F]/90 p-5 sm:p-6 shadow-2xl">
      {/* Album-art-driven night-club calm ambient glow */}
      <div
        className="pointer-events-none absolute -top-24 -left-24 h-72 w-72 rounded-full opacity-25 blur-3xl transition-colors duration-700"
        style={{ backgroundColor: glowColor }}
      />
      <div
        className="pointer-events-none absolute -bottom-24 -right-24 h-72 w-72 rounded-full opacity-20 blur-3xl transition-colors duration-700"
        style={{ backgroundColor: '#1ED760' }}
      />

      {/* Browser autoplay gesture overlay (PS06 SYNC-4) */}
      {autoplayBlocked && (
        <div className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-[#0A0A0F]/85 backdrop-blur-md p-6 text-center">
          <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-[#1ED760]/20 text-[#1ED760] animate-pulse">
            <Headphones className="h-7 w-7" />
          </div>
          <h3 className="text-lg font-bold text-[#F4F4F5]">Audio ready to sync</h3>
          <p className="mt-1 max-w-xs text-xs text-[#A1A1AA]">
            Your browser requires one tap before starting synchronized room playback.
          </p>
          <button
            type="button"
            onClick={onUnlockAudio}
            className="mt-4 rounded-full bg-[#1ED760] px-6 py-2.5 text-sm font-bold text-[#0A0A0F] shadow-lg shadow-[#1ED760]/25 hover:brightness-110 transition cursor-pointer"
          >
            Tap to start listening
          </button>
        </div>
      )}

      <div className="relative z-10 flex flex-col gap-5 lg:flex-row lg:items-center">
        {/* Artwork + Floating Reactions */}
        <div className="relative mx-auto w-full max-w-[260px] shrink-0 aspect-square overflow-hidden rounded-2xl border border-white/15 bg-[#0A0A0F] shadow-xl">
          {track?.coverUrl ? (
            <img
              src={track.coverUrl}
              alt={track.title}
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full w-full flex-col items-center justify-center text-center p-4 text-[#A1A1AA]">
              <Sparkles className="h-10 w-10 text-[#8B5CF6] mb-2" />
              <p className="text-sm font-semibold text-[#F4F4F5]">Queue is idle</p>
              <p className="text-xs mt-1">Add a song from the queue panel to start listening together</p>
            </div>
          )}
          <ReactionsOverlay reactions={reactions} />
          {isBuffering && playback?.isPlaying && (
            <div className="absolute bottom-2 left-2 rounded-full bg-black/75 px-2.5 py-1 text-[11px] text-amber-300">
              Buffering… resyncing
            </div>
          )}
        </div>

        {/* Metadata, Progress, Controls */}
        <div className="flex w-full flex-1 flex-col justify-between gap-4 min-w-0">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] font-medium text-[#F4F4F5]">
                {track?.genre || 'Standby'}
              </span>
              {playback?.addedByName && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#8B5CF6]/15 border border-[#8B5CF6]/30 px-2.5 py-0.5 text-[11px] text-[#DDD6FE]">
                  <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-[#8B5CF6] text-[9px] font-bold text-white">
                    {playback.addedByName.charAt(0).toUpperCase()}
                  </span>
                  Added by {playback.addedByName}
                </span>
              )}
            </div>

            <h2 className="mt-2 truncate text-xl sm:text-2xl font-bold text-[#F4F4F5]">
              {track?.title || 'No track playing'}
            </h2>
            <p className="truncate text-sm text-[#A1A1AA]">
              {track?.artist || 'Add a licensed track from the queue or library'}
            </p>
            {track?.licence && (
              <p className="mt-1 truncate text-[11px] text-[#A1A1AA]/80" title={track.attribution}>
                Licence: <span className="text-[#F4F4F5]/90">{track.licence}</span> · {track.source}
              </p>
            )}
          </div>

          {/* Web Audio API Visualizer (P2) */}
          <Visualizer isPlaying={Boolean(playback?.isPlaying)} accentColor={glowColor} />

          {/* Synchronized Progress Bar */}
          <div>
            <input
              type="range"
              min={0}
              max={Math.max(1, durationMs)}
              value={Math.min(Math.max(0, effectivePos), Math.max(1, durationMs))}
              disabled={!canControl || !track}
              onChange={(e) => setSeekingPos(Number(e.target.value))}
              onMouseUp={() => {
                if (seekingPos !== null && canControl) {
                  onCommand('SEEK', seekingPos);
                  setSeekingPos(null);
                }
              }}
              onTouchEnd={() => {
                if (seekingPos !== null && canControl) {
                  onCommand('SEEK', seekingPos);
                  setSeekingPos(null);
                }
              }}
              aria-label="Playback seek slider"
              className="w-full accent-[#1ED760] cursor-pointer disabled:cursor-default disabled:opacity-75"
            />
            <div className="mt-1 flex justify-between font-mono-sync text-xs text-[#A1A1AA]">
              <span>{formatMs(effectivePos)}</span>
              <span>{formatMs(durationMs)}</span>
            </div>
          </div>

          {/* Role-Aware Playback Controls + Vote-to-Skip + Volume */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              {canControl ? (
                <>
                  <button
                    type="button"
                    onClick={() => onCommand(playback?.isPlaying ? 'PAUSE' : 'PLAY')}
                    aria-label={playback?.isPlaying ? 'Pause' : 'Play'}
                    className="flex h-11 w-11 items-center justify-center rounded-full bg-[#1ED760] text-[#0A0A0F] shadow-lg shadow-[#1ED760]/25 hover:brightness-110 active:scale-95 transition cursor-pointer"
                  >
                    {playback?.isPlaying ? (
                      <Pause className="h-5 w-5 fill-current" />
                    ) : (
                      <Play className="h-5 w-5 fill-current ml-0.5" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => onCommand('SKIP')}
                    disabled={!track}
                    aria-label="Skip track"
                    className="flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-white/5 text-[#F4F4F5] hover:bg-white/10 disabled:opacity-40 transition cursor-pointer"
                  >
                    <SkipForward className="h-4 w-4" />
                  </button>
                </>
              ) : (
                <div
                  className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-black/30 px-3 py-2 text-xs text-[#A1A1AA]"
                  title="Only Host or DJs can pause, play, seek, or skip directly."
                >
                  <Lock className="h-3.5 w-3.5 text-[#8B5CF6]" />
                  <span>Listener mode (ask Host for DJ to control playback)</span>
                </div>
              )}

              {track && (
                <button
                  type="button"
                  onClick={onSkipVote}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-2 text-xs font-semibold transition cursor-pointer ${
                    hasVotedSkip
                      ? 'border-[#8B5CF6] bg-[#8B5CF6]/25 text-[#EDE9FE]'
                      : 'border-white/15 bg-white/5 text-[#F4F4F5] hover:border-[#8B5CF6]/50'
                  }`}
                >
                  <ThumbsUp className="h-3.5 w-3.5" />
                  <span>
                    Vote Skip ({skipProgress?.votes || 0}/{skipProgress?.needed || 1})
                  </span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onVolumeChange(volume > 0 ? 0 : 0.85)}
                aria-label={volume > 0 ? 'Mute audio' : 'Unmute audio'}
                className="text-[#A1A1AA] hover:text-[#F4F4F5] cursor-pointer"
              >
                {volume > 0 ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={volume}
                onChange={(e) => onVolumeChange(Number(e.target.value))}
                aria-label="Local volume"
                className="w-20 accent-[#8B5CF6] cursor-pointer"
              />
            </div>
          </div>

          {/* Emoji Reactions */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-white/5">
            <span className="text-[11px] uppercase tracking-wider text-[#A1A1AA]">Live Reactions</span>
            <ReactionBar onReact={onReact} />
          </div>
        </div>
      </div>
    </section>
  );
}
