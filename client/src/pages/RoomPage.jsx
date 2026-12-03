import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  Check,
  Copy,
  Link2,
  ListMusic,
  LogOut,
  MessageSquare,
  Users,
  AlertTriangle,
} from 'lucide-react';
import { api, resolveStreamEndpoint } from '../services/api.js';
import { connectSocket } from '../socket/socketClient.js';
import { useAuthStore } from '../store/authStore.js';
import { useRoomStore } from '../store/roomStore.js';
import { startPeriodicClockSync } from '../sync/clock.js';
import { computeExpectedPositionMs, startDriftLoop } from '../sync/driftLoop.js';
import { syncPlayer } from '../sync/player.js';
import { DriftMeter } from '../components/DriftMeter.jsx';
import { Player } from '../components/Player.jsx';
import { QueuePanel } from '../components/QueuePanel.jsx';
import { MembersPanel } from '../components/MembersPanel.jsx';
import { ChatPanel } from '../components/ChatPanel.jsx';

export function RoomPage() {
  const { code } = useParams();
  const roomCode = String(code || '').toUpperCase();
  const navigate = useNavigate();

  const { user, guestJoin } = useAuthStore();
  const store = useRoomStore();

  const [guestName, setGuestName] = useState('');
  const [guestError, setGuestError] = useState('');
  const [joiningGuest, setJoiningGuest] = useState(false);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');
  const [copiedType, setCopiedType] = useState('');
  const [mobileTab, setMobileTab] = useState('queue');
  const [volume, setVolume] = useState(0.85);

  const socketRef = useRef(null);
  const lastDriftRef = useRef(0);
  const lastOffsetRef = useRef(0);
  const explicitlyLeftRef = useRef(false);

  const showToast = useCallback((msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 2600);
  }, []);

  const applyPlaybackToAudio = useCallback(async (playback) => {
    if (!playback || !playback.trackId) {
      await syncPlayer.applyServerPlaybackState(playback, '');
      return;
    }
    try {
      let signedUrl = '';
      if (syncPlayer.currentTrackId !== playback.trackId) {
        signedUrl = syncPlayer.getCachedStreamUrl(playback.trackId);
        if (!signedUrl) {
          const tokenRes = await api.get(`/tracks/${playback.trackId}/stream-token`);
          signedUrl = resolveStreamEndpoint(tokenRes.streamUrl);
        }
      }
      await syncPlayer.applyServerPlaybackState(playback, signedUrl);
    } catch (err) {
      showToast(err.message || 'Failed to load track audio');
    }
  }, [showToast]);

  useEffect(() => {
    syncPlayer.setVolume(volume);
  }, [volume]);

  useEffect(() => {
    if (!user) {
      setLoading(false);
      return undefined;
    }

    let cancelled = false;
    let stopClockSync = null;
    let stopDriftLoop = null;
    let driftReportTimer = null;
    let preloadCheckTimer = null;
    explicitlyLeftRef.current = false;

    syncPlayer.onAutoplayChange = (blocked) => store.setAutoplayBlocked(blocked);
    syncPlayer.onBufferingChange = (buffering) => store.setBuffering(buffering);
    syncPlayer.onAudioError = (msg) => showToast(msg);

    const socket = connectSocket();
    socketRef.current = socket;

    const joinAndSync = () => {
      if (!socket) return;
      socket.emit('room:join', { code: roomCode }, async (ack) => {
        if (cancelled) return;
        if (!ack?.ok) {
          setError(ack?.error?.message || 'Unable to join room');
          setLoading(false);
          return;
        }
        setError('');
        setLoading(false);
        store.setSnapshot(ack.snapshot, user.id);
        await applyPlaybackToAudio(ack.snapshot.playback);
        try {
          const msgRes = await api.get(`/rooms/${roomCode}/messages`);
          if (!cancelled) store.setMessages(msgRes.items || []);
        } catch {
          // Ignore if guest or transient failure
        }
      });
    };

    const onConnect = () => {
      if (stopClockSync) stopClockSync();
      stopClockSync = startPeriodicClockSync(socket, (stats) => {
        lastOffsetRef.current = stats.offsetMs;
        store.setClockStats(stats);
        const curPlayback = useRoomStore.getState().playback;
        if (curPlayback?.isPlaying && curPlayback?.trackId) {
          syncPlayer.resyncToState(curPlayback, 120);
        }
      });
      joinAndSync();
    };

    const onPlaybackState = async (nextPlayback) => {
      const accepted = store.applyPlaybackState(nextPlayback);
      if (accepted) {
        await applyPlaybackToAudio(nextPlayback);
      }
    };

    const onQueueUpdated = (payload) => store.applyQueueUpdate(payload);
    const onMembersUpdated = (payload) => store.setMembersUpdate(payload, user.id);
    const onSettingsUpdated = (payload) => store.setSettingsUpdate(payload);
    const onSkipProgress = (payload) => store.setSkipProgress(payload);
    const onChatMessage = (msg) => store.addMessage(msg);
    const onTyping = (payload) => store.setTypingUser(payload);
    const onReaction = (reaction) => store.addReaction(reaction);
    const onDiagnostics = (list) => store.setDiagnostics(list);
    const onKicked = (payload) => {
      if (payload.userId === user.id) {
        syncPlayer.reset();
        store.setKickedReason(payload.reason || 'You were removed from this room');
      }
    };
    const onClosed = (payload) => {
      syncPlayer.reset();
      store.setClosedReason(payload.reason || 'Room ended');
    };
    const onErrorEvent = (err) => {
      showToast(err.message || 'Action rejected');
    };

    socket.on('connect', onConnect);
    socket.on('playback:state', onPlaybackState);
    socket.on('queue:updated', onQueueUpdated);
    socket.on('room:members_updated', onMembersUpdated);
    socket.on('room:settings_updated', onSettingsUpdated);
    socket.on('skip:progress', onSkipProgress);
    socket.on('chat:message', onChatMessage);
    socket.on('chat:typing', onTyping);
    socket.on('reaction', onReaction);
    socket.on('room:diagnostics', onDiagnostics);
    socket.on('room:kicked', onKicked);
    socket.on('room:closed', onClosed);
    socket.on('error:event', onErrorEvent);

    if (socket.connected) {
      onConnect();
    }

    // 1000 ms drift correction loop (PS06 SYNC-3)
    stopDriftLoop = startDriftLoop({
      getAudio: () => syncPlayer.getAudioElement(),
      getPlaybackState: () => useRoomStore.getState().playback,
      onDriftSample: (info) => {
        lastDriftRef.current = info.driftMs;
        store.setDriftInfo(info);
      },
    });

    // Report drift every 5 seconds for host debugging view
    driftReportTimer = setInterval(() => {
      if (socket.connected && useRoomStore.getState().room) {
        socket.emit('client:drift', {
          code: roomCode,
          driftMs: lastDriftRef.current,
          offsetMs: lastOffsetRef.current,
        });
      }
    }, 5000);

    // P1: Preload next queued track 15s before current track ends
    preloadCheckTimer = setInterval(async () => {
      const { playback, queue } = useRoomStore.getState();
      if (!playback?.isPlaying || !playback?.track?.durationMs || !queue?.length) return;
      const expected = computeExpectedPositionMs(playback);
      const remainingMs = playback.track.durationMs - expected;
      const nextTrack = queue[0]?.trackId;
      if (remainingMs <= 15000 && remainingMs > 1000 && nextTrack?._id) {
        if (syncPlayer.preloadedTrackId !== nextTrack._id) {
          try {
            const tokenRes = await api.get(`/tracks/${nextTrack._id}/stream-token`);
            syncPlayer.preloadNextTrack(
              nextTrack._id,
              resolveStreamEndpoint(tokenRes.streamUrl),
              tokenRes.expiresInSec
            );
          } catch {
            // Non-fatal preload failure
          }
        }
      }
    }, 3000);

    return () => {
      cancelled = true;
      if (stopClockSync) stopClockSync();
      if (stopDriftLoop) stopDriftLoop();
      clearInterval(driftReportTimer);
      clearInterval(preloadCheckTimer);

      if (!explicitlyLeftRef.current && socket?.connected) {
        socket.emit('room:leave', { code: roomCode, disconnectOnly: true });
      }

      socket.off('connect', onConnect);
      socket.off('playback:state', onPlaybackState);
      socket.off('queue:updated', onQueueUpdated);
      socket.off('room:members_updated', onMembersUpdated);
      socket.off('room:settings_updated', onSettingsUpdated);
      socket.off('skip:progress', onSkipProgress);
      socket.off('chat:message', onChatMessage);
      socket.off('chat:typing', onTyping);
      socket.off('reaction', onReaction);
      socket.off('room:diagnostics', onDiagnostics);
      socket.off('room:kicked', onKicked);
      socket.off('room:closed', onClosed);
      socket.off('error:event', onErrorEvent);

      syncPlayer.reset();
      store.resetRoom();
    };
  }, [roomCode, user?.id]);

  const handleGuestSubmit = async (e) => {
    e.preventDefault();
    setGuestError('');
    setJoiningGuest(true);
    try {
      await guestJoin(guestName.trim(), roomCode);
    } catch (err) {
      setGuestError(err.message || 'Unable to join as guest');
    } finally {
      setJoiningGuest(false);
    }
  };

  const copyText = async (value, type) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedType(type);
      setTimeout(() => setCopiedType(''), 1800);
    } catch {
      showToast('Copy failed');
    }
  };

  const emitCommand = (action, positionMs = undefined, trackId = undefined) => {
    socketRef.current?.emit('playback:command', {
      code: roomCode,
      action,
      ...(positionMs !== undefined ? { positionMs } : {}),
      ...(trackId ? { trackId } : {}),
    });
  };

  const handleLeave = async () => {
    explicitlyLeftRef.current = true;
    socketRef.current?.emit('room:leave', { code: roomCode });
    await api.post(`/rooms/${roomCode}/leave`).catch(() => {});
    syncPlayer.reset();
    navigate('/');
  };

  // Unauthenticated view -> Guest Join (P1) or Sign In
  if (!user) {
    return (
      <div className="mx-auto flex min-h-[calc(100vh-72px)] max-w-md items-center px-4 py-10">
        <div className="w-full rounded-3xl border border-white/10 bg-[#15151F] p-6 sm:p-8 shadow-2xl space-y-5">
          <div>
            <span className="rounded-full bg-[#8B5CF6]/20 px-3 py-1 font-mono-sync text-xs text-[#DDD6FE]">
              Room {roomCode}
            </span>
            <h1 className="mt-3 text-xl font-bold text-[#F4F4F5]">Join this listening session</h1>
            <p className="mt-1 text-xs text-[#A1A1AA]">
              Jump in as a guest with a display name, or sign in with your PulseJam account.
            </p>
          </div>

          {guestError && (
            <p className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
              {guestError}
            </p>
          )}

          <form onSubmit={handleGuestSubmit} className="space-y-3">
            <input
              type="text"
              value={guestName}
              onChange={(e) => setGuestName(e.target.value)}
              placeholder="Your display name (e.g. Riya)"
              minLength={2}
              maxLength={40}
              required
              className="w-full rounded-xl border border-white/10 bg-[#0A0A0F] px-3.5 py-2.5 text-sm text-[#F4F4F5] focus:border-[#1ED760] focus:outline-none"
            />
            <button
              type="submit"
              disabled={joiningGuest}
              className="w-full rounded-full bg-[#1ED760] py-2.5 text-sm font-bold text-[#0A0A0F] hover:brightness-110 disabled:opacity-50 cursor-pointer"
            >
              {joiningGuest ? 'Joining...' : 'Join as Guest'}
            </button>
          </form>

          <div className="border-t border-white/10 pt-4 text-center text-xs text-[#A1A1AA]">
            Have an account?{' '}
            <Link
              to="/login"
              state={{ from: `/room/${roomCode}` }}
              className="font-semibold text-[#1ED760] hover:underline"
            >
              Sign in instead
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (store.kickedReason || store.closedReason || error) {
    return (
      <div className="mx-auto flex min-h-[calc(100vh-72px)] max-w-md items-center px-4">
        <div className="w-full rounded-3xl border border-rose-500/30 bg-[#15151F] p-6 text-center space-y-4">
          <AlertTriangle className="mx-auto h-10 w-10 text-rose-400" />
          <h2 className="text-lg font-bold text-[#F4F4F5]">
            {store.kickedReason || store.closedReason || error}
          </h2>
          <Link
            to="/"
            className="inline-block rounded-full bg-[#1ED760] px-5 py-2 text-xs font-bold text-[#0A0A0F]"
          >
            Back to Rooms
          </Link>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 space-y-6">
        <div className="h-12 animate-pulse rounded-2xl bg-[#15151F]" />
        <div className="h-72 animate-pulse rounded-3xl bg-[#15151F]" />
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-7xl px-4 py-5 sm:px-6 space-y-5">
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 rounded-full border border-white/15 bg-[#15151F] px-4 py-2 text-xs font-medium text-[#F4F4F5] shadow-xl">
          {toast}
        </div>
      )}

      {/* Room Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#15151F]/90 px-4 py-3">
        <div className="flex items-center gap-3 min-w-0">
          <img
            src={store.room?.coverUrl}
            alt={store.room?.name}
            className="h-10 w-10 rounded-xl object-cover shrink-0 bg-[#0A0A0F]"
          />
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="truncate text-base sm:text-lg font-bold text-[#F4F4F5]">
                {store.room?.name}
              </h1>
              <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] uppercase text-[#A1A1AA]">
                {store.room?.visibility}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#A1A1AA]">
              <button
                type="button"
                onClick={() => copyText(roomCode, 'code')}
                className="inline-flex items-center gap-1 font-mono-sync text-[#1ED760] hover:underline cursor-pointer"
              >
                <span>Code: {roomCode}</span>
                {copiedType === 'code' ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
              </button>
              <span>·</span>
              <button
                type="button"
                onClick={() => copyText(window.location.href, 'link')}
                className="inline-flex items-center gap-1 text-[#C4B5FD] hover:underline cursor-pointer"
              >
                <Link2 className="h-3 w-3" />
                <span>{copiedType === 'link' ? 'Link copied!' : 'Copy invite link'}</span>
              </button>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <DriftMeter
            driftInfo={store.driftInfo}
            clockStats={store.clockStats}
            isBuffering={store.isBuffering}
          />
          <button
            type="button"
            onClick={handleLeave}
            className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-[#A1A1AA] hover:text-rose-300 hover:border-rose-500/40 transition cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Leave</span>
          </button>
        </div>
      </div>

      {/* Synchronized Player */}
      <Player
        playback={store.playback}
        myRole={store.myRole}
        userId={user.id}
        skipProgress={store.skipProgress}
        reactions={store.reactions}
        autoplayBlocked={store.autoplayBlocked}
        isBuffering={store.isBuffering}
        onCommand={emitCommand}
        onSkipVote={() => socketRef.current?.emit('skip:vote', { code: roomCode })}
        onReact={(emoji) => socketRef.current?.emit('reaction', { code: roomCode, emoji })}
        onUnlockAudio={() => syncPlayer.unlockFromUserGesture(store.playback)}
        volume={volume}
        onVolumeChange={setVolume}
      />

      {/* Mobile Tabs (PS06 Section 6/13: Player on top, Queue/Members/Chat tabs) */}
      <div className="grid grid-cols-3 gap-2 rounded-2xl border border-white/10 bg-[#15151F] p-1.5 lg:hidden">
        {[
          { id: 'queue', label: `Queue (${store.queue.length})`, icon: ListMusic },
          { id: 'members', label: `Members (${store.members.filter((m) => m.isOnline).length})`, icon: Users },
          { id: 'chat', label: 'Chat', icon: MessageSquare },
        ].map((t) => {
          const Icon = t.icon;
          const active = mobileTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setMobileTab(t.id)}
              className={`flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold transition cursor-pointer ${
                active ? 'bg-[#1ED760] text-[#0A0A0F]' : 'text-[#A1A1AA]'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* Main Content Grid */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className={`lg:col-span-7 ${mobileTab === 'queue' ? 'block' : 'hidden lg:block'}`}>
          <QueuePanel
            roomCode={roomCode}
            queue={store.queue}
            myRole={store.myRole}
            whoCanAdd={store.room?.settings?.whoCanAdd}
            userId={user.id}
            isGuest={user.isGuest}
            onAddTrack={(trackId) => socketRef.current?.emit('queue:add', { code: roomCode, trackId })}
            onVote={(itemId) => socketRef.current?.emit('queue:vote', { code: roomCode, itemId })}
            onRemove={(itemId) => socketRef.current?.emit('queue:remove', { code: roomCode, itemId })}
            onReorder={(orderedIds) =>
              socketRef.current?.emit('queue:reorder', { code: roomCode, orderedIds })
            }
            onPlayNow={(trackId) => emitCommand('PLAY', 0, trackId)}
          />
        </div>

        <div className="space-y-5 lg:col-span-5">
          <div className={mobileTab === 'members' ? 'block' : 'hidden lg:block'}>
            <MembersPanel
              room={store.room}
              members={store.members}
              myRole={store.myRole}
              userId={user.id}
              diagnostics={store.diagnostics}
              onToggleDJ={async (targetId, role) => {
                try {
                  await api.patch(`/rooms/${roomCode}/members/${targetId}/role`, { role });
                } catch (err) {
                  showToast(err.message || 'Failed to update role');
                }
              }}
              onKick={async (targetId) => {
                try {
                  await api.post(`/rooms/${roomCode}/members/${targetId}/kick`, {});
                } catch (err) {
                  showToast(err.message || 'Failed to kick member');
                }
              }}
              onBan={async (targetId) => {
                try {
                  await api.post(`/rooms/${roomCode}/members/${targetId}/ban`, {});
                } catch (err) {
                  showToast(err.message || 'Failed to ban member');
                }
              }}
              onMute={async (targetId, isMuted) => {
                try {
                  await api.patch(`/rooms/${roomCode}/members/${targetId}/mute`, { isMuted });
                } catch (err) {
                  showToast(err.message || 'Failed to update mute');
                }
              }}
              onTransferHost={async (targetUserId) => {
                try {
                  await api.post(`/rooms/${roomCode}/transfer-host`, { targetUserId });
                  showToast('Host transferred');
                } catch (err) {
                  showToast(err.message || 'Failed to transfer host');
                }
              }}
              onUpdateSettings={async (settings) => {
                try {
                  await api.patch(`/rooms/${roomCode}/settings`, settings);
                  showToast('Room settings saved');
                } catch (err) {
                  showToast(err.message || 'Failed to update settings');
                }
              }}
              onEndRoom={async () => {
                try {
                  await api.del(`/rooms/${roomCode}`);
                } catch (err) {
                  showToast(err.message || 'Failed to end room');
                }
              }}
            />
          </div>

          <div className={mobileTab === 'chat' ? 'block' : 'hidden lg:block'}>
            <ChatPanel
              roomCode={roomCode}
              messages={store.messages}
              typingUsers={store.typingUsers}
              notices={store.notices}
              onSendMessage={(text) =>
                socketRef.current?.emit('chat:message', { code: roomCode, text })
              }
              onTyping={(isTyping) =>
                socketRef.current?.emit('chat:typing', { code: roomCode, isTyping })
              }
            />
          </div>
        </div>
      </div>
    </main>
  );
}
