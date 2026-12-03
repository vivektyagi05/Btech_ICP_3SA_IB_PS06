import { useEffect, useState } from 'react';
import {
  Ban,
  Crown,
  Disc,
  MicOff,
  Mic,
  Settings,
  UserMinus,
  Activity,
  Power,
} from 'lucide-react';

export function MembersPanel({
  room,
  members,
  myRole,
  userId,
  diagnostics,
  onToggleDJ,
  onKick,
  onBan,
  onMute,
  onTransferHost,
  onUpdateSettings,
  onEndRoom,
}) {
  const isHost = myRole === 'HOST';
  const [showSettings, setShowSettings] = useState(false);
  const [visibility, setVisibility] = useState(room?.visibility || 'PUBLIC');
  const [whoCanAdd, setWhoCanAdd] = useState(room?.settings?.whoCanAdd || 'ALL');
  const [skipThresholdPct, setSkipThresholdPct] = useState(room?.settings?.skipThresholdPct || 60);

  useEffect(() => {
    setVisibility(room?.visibility || 'PUBLIC');
    setWhoCanAdd(room?.settings?.whoCanAdd || 'ALL');
    setSkipThresholdPct(room?.settings?.skipThresholdPct || 60);
  }, [room?.visibility, room?.settings?.whoCanAdd, room?.settings?.skipThresholdPct]);

  const onlineMembers = members.filter((m) => m.isOnline);
  const diagByUser = new Map((diagnostics || []).map((d) => [d.userId, d]));

  const roleBadge = (role) => {
    if (role === 'HOST') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-[#1ED760]/20 border border-[#1ED760]/40 px-2 py-0.5 text-[10px] font-bold text-[#1ED760]">
          <Crown className="h-3 w-3" /> HOST
        </span>
      );
    }
    if (role === 'DJ') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-[#8B5CF6]/20 border border-[#8B5CF6]/40 px-2 py-0.5 text-[10px] font-bold text-[#C4B5FD]">
          <Disc className="h-3 w-3" /> DJ
        </span>
      );
    }
    return (
      <span className="rounded-full bg-white/5 border border-white/10 px-2 py-0.5 text-[10px] text-[#A1A1AA]">
        Listener
      </span>
    );
  };

  return (
    <div className="flex flex-col gap-4 rounded-3xl border border-white/10 bg-[#15151F]/90 p-4 sm:p-5">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-base font-bold text-[#F4F4F5]">
            Listeners ({onlineMembers.length} online)
          </h3>
          <p className="text-xs text-[#A1A1AA]">
            Skip threshold: {room?.settings?.skipThresholdPct || 60}% · Add: {room?.settings?.whoCanAdd || 'ALL'}
          </p>
        </div>

        {isHost && (
          <button
            type="button"
            onClick={() => setShowSettings((s) => !s)}
            className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-[#F4F4F5] hover:bg-white/10 cursor-pointer"
          >
            <Settings className="h-3.5 w-3.5" />
            <span>Room Controls</span>
          </button>
        )}
      </div>

      {isHost && showSettings && (
        <div className="rounded-2xl border border-[#1ED760]/25 bg-[#0A0A0F] p-3.5 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <label className="text-xs text-[#A1A1AA] space-y-1 block">
              <span>Visibility</span>
              <select
                value={visibility}
                onChange={(e) => setVisibility(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-[#15151F] px-2.5 py-1.5 text-xs text-[#F4F4F5]"
              >
                <option value="PUBLIC">Public</option>
                <option value="PRIVATE">Private</option>
              </select>
            </label>
            <label className="text-xs text-[#A1A1AA] space-y-1 block">
              <span>Who can add songs</span>
              <select
                value={whoCanAdd}
                onChange={(e) => setWhoCanAdd(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-[#15151F] px-2.5 py-1.5 text-xs text-[#F4F4F5]"
              >
                <option value="ALL">Everyone</option>
                <option value="DJ_ONLY">Host & DJs</option>
                <option value="HOST_ONLY">Host only</option>
              </select>
            </label>
            <label className="text-xs text-[#A1A1AA] space-y-1 block">
              <span>Skip vote threshold ({skipThresholdPct}%)</span>
              <input
                type="range"
                min={10}
                max={100}
                step={5}
                value={skipThresholdPct}
                onChange={(e) => setSkipThresholdPct(Number(e.target.value))}
                className="w-full accent-[#1ED760]"
              />
            </label>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                onUpdateSettings({ visibility, whoCanAdd, skipThresholdPct });
                setShowSettings(false);
              }}
              className="rounded-full bg-[#1ED760] px-4 py-1.5 text-xs font-bold text-[#0A0A0F] cursor-pointer"
            >
              Save Settings
            </button>
            <button
              type="button"
              onClick={onEndRoom}
              className="inline-flex items-center gap-1 rounded-full border border-rose-500/40 bg-rose-500/15 px-3 py-1.5 text-xs font-semibold text-rose-300 hover:bg-rose-500/25 cursor-pointer"
            >
              <Power className="h-3.5 w-3.5" />
              <span>End Room</span>
            </button>
          </div>
        </div>
      )}

      {/* Member List */}
      <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
        {members.map((m) => {
          const diag = diagByUser.get(m.userId);
          const absD = Math.abs(diag?.driftMs || 0);
          const driftColor =
            absD >= 300 ? 'text-rose-400' : absD >= 100 ? 'text-amber-300' : 'text-[#1ED760]';

          return (
            <div
              key={m.userId}
              className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/10 bg-[#0A0A0F]/70 p-2.5"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#8B5CF6] to-[#1ED760] text-xs font-bold text-[#0A0A0F]">
                  {m.name.charAt(0).toUpperCase()}
                  <span
                    className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-[#0A0A0F] ${
                      m.isOnline ? 'bg-[#1ED760]' : 'bg-zinc-500'
                    }`}
                  />
                </div>

                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate text-sm font-medium text-[#F4F4F5]">
                      {m.name} {m.userId === userId ? '(You)' : ''}
                    </span>
                    {roleBadge(m.role)}
                    {m.isMuted && (
                      <span className="rounded bg-rose-500/20 px-1.5 py-0.5 text-[10px] text-rose-300">
                        Muted
                      </span>
                    )}
                  </div>
                  {diag && m.isOnline && (
                    <p className={`font-mono-sync text-[11px] ${driftColor}`}>
                      <Activity className="inline h-3 w-3 mr-1" />
                      drift {diag.driftMs >= 0 ? '+' : ''}
                      {diag.driftMs} ms
                      {diag.offsetMs !== null ? ` · offset ${diag.offsetMs} ms` : ''}
                    </p>
                  )}
                </div>
              </div>

              {isHost && m.userId !== userId && (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => onToggleDJ(m.userId, m.role === 'DJ' ? 'LISTENER' : 'DJ')}
                    title={m.role === 'DJ' ? 'Revoke DJ' : 'Make DJ'}
                    className={`rounded-full border px-2.5 py-1 text-[11px] font-medium cursor-pointer ${
                      m.role === 'DJ'
                        ? 'border-[#8B5CF6]/50 bg-[#8B5CF6]/20 text-[#DDD6FE]'
                        : 'border-white/10 bg-white/5 text-[#A1A1AA] hover:text-[#F4F4F5]'
                    }`}
                  >
                    {m.role === 'DJ' ? 'Revoke DJ' : 'Make DJ'}
                  </button>

                  {!m.isGuest && (
                    <button
                      type="button"
                      onClick={() => onTransferHost(m.userId)}
                      title="Transfer Host"
                      className="rounded-full p-1.5 text-[#A1A1AA] hover:bg-[#1ED760]/15 hover:text-[#1ED760] cursor-pointer"
                    >
                      <Crown className="h-3.5 w-3.5" />
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => onMute(m.userId, !m.isMuted)}
                    title={m.isMuted ? 'Unmute chat' : 'Mute chat'}
                    className="rounded-full p-1.5 text-[#A1A1AA] hover:bg-amber-500/15 hover:text-amber-300 cursor-pointer"
                  >
                    {m.isMuted ? <Mic className="h-3.5 w-3.5" /> : <MicOff className="h-3.5 w-3.5" />}
                  </button>

                  <button
                    type="button"
                    onClick={() => onKick(m.userId)}
                    title="Kick member"
                    className="rounded-full p-1.5 text-[#A1A1AA] hover:bg-rose-500/15 hover:text-rose-400 cursor-pointer"
                  >
                    <UserMinus className="h-3.5 w-3.5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => onBan(m.userId)}
                    title="Ban member"
                    className="rounded-full p-1.5 text-[#A1A1AA] hover:bg-rose-500/20 hover:text-rose-400 cursor-pointer"
                  >
                    <Ban className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
