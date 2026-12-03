import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, Users, Radio, ArrowRight, Lock, Globe, Music2, Search } from 'lucide-react';
import { api } from '../services/api.js';
import { useAuthStore } from '../store/authStore.js';

export function HomePage() {
  const { user } = useAuthStore();
  const navigate = useNavigate();

  const [publicRooms, setPublicRooms] = useState([]);
  const [recentRooms, setRecentRooms] = useState([]);
  const [roomSearch, setRoomSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [joinCode, setJoinCode] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [roomName, setRoomName] = useState('');
  const [visibility, setVisibility] = useState('PUBLIC');
  const [coverUrl, setCoverUrl] = useState('');
  const [creating, setCreating] = useState(false);

  const loadDirectory = async (searchQuery = roomSearch) => {
    setLoading(true);
    setError('');
    try {
      const pub = await api.get(
        `/rooms/public?limit=12&search=${encodeURIComponent(searchQuery.trim())}`
      );
      setPublicRooms(pub.items || []);
      if (user && !user.isGuest) {
        const rec = await api.get('/rooms/recent').catch(() => ({ items: [] }));
        setRecentRooms(rec.items || []);
      } else {
        setRecentRooms([]);
      }
    } catch (err) {
      setError(err.message || 'Unable to load rooms');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDirectory();
  }, [user?.id]);

  const handleCreateRoom = async (e) => {
    e.preventDefault();
    if (!user) {
      navigate('/login');
      return;
    }
    setCreating(true);
    setError('');
    try {
      const data = await api.post('/rooms', {
        name: roomName.trim(),
        visibility,
        coverUrl: coverUrl.trim(),
      });
      navigate(`/room/${data.room.code}`);
    } catch (err) {
      setError(err.message || 'Failed to create room');
    } finally {
      setCreating(false);
    }
  };

  const handleJoinCode = (e) => {
    e.preventDefault();
    const cleaned = joinCode.trim().toUpperCase();
    if (!cleaned) return;
    navigate(`/room/${cleaned}`);
  };

  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 space-y-10">
      {/* Hero + Actions */}
      <section className="relative overflow-hidden rounded-3xl border border-white/10 bg-gradient-to-br from-[#15151F] via-[#12121C] to-[#0A0A0F] p-6 sm:p-10">
        <div className="pointer-events-none absolute -top-24 right-0 h-72 w-72 rounded-full bg-[#8B5CF6]/20 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 left-10 h-64 w-64 rounded-full bg-[#1ED760]/15 blur-3xl" />

        <div className="relative z-10 flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-xl">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#1ED760]/30 bg-[#1ED760]/10 px-3 py-1 text-xs font-semibold text-[#1ED760]">
              <Radio className="h-3.5 w-3.5" />
              Sub-150ms Synchronized Listening
            </span>
            <h1 className="mt-3 text-3xl sm:text-4xl font-extrabold tracking-tight text-[#F4F4F5]">
              Listen together on any device, at the exact same beat.
            </h1>
            <p className="mt-2.5 text-sm text-[#A1A1AA]">
              Host a private or public jam room, queue Creative Commons tracks, vote to skip, and chat in real time with continuous NTP-style clock drift correction.
            </p>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <button
              type="button"
              onClick={() => {
                if (!user) return navigate('/login');
                setShowCreate((v) => !v);
              }}
              className="inline-flex items-center justify-center gap-2 rounded-full bg-[#1ED760] px-6 py-3 text-sm font-bold text-[#0A0A0F] shadow-lg shadow-[#1ED760]/25 hover:brightness-110 transition cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              <span>Create Room</span>
            </button>

            <form onSubmit={handleJoinCode} className="flex items-center gap-2">
              <input
                type="text"
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                placeholder="Enter room code"
                maxLength={10}
                className="w-40 rounded-full border border-white/15 bg-[#0A0A0F]/80 px-4 py-3 text-sm font-mono-sync uppercase text-[#F4F4F5] placeholder:normal-case placeholder:font-sans focus:border-[#8B5CF6] focus:outline-none"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-4 py-3 text-sm font-semibold text-[#F4F4F5] hover:bg-white/10 transition cursor-pointer"
              >
                <span>Join</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </form>
          </div>
        </div>

        {/* Create Room Form */}
        {showCreate && (
          <form
            onSubmit={handleCreateRoom}
            className="relative z-10 mt-6 grid grid-cols-1 gap-4 rounded-2xl border border-white/10 bg-[#0A0A0F]/85 p-5 sm:grid-cols-3"
          >
            <label className="block space-y-1 text-xs">
              <span className="text-[#A1A1AA]">Room Name</span>
              <input
                type="text"
                value={roomName}
                onChange={(e) => setRoomName(e.target.value)}
                placeholder="Late Night Lo-fi"
                minLength={2}
                maxLength={80}
                required
                className="w-full rounded-xl border border-white/10 bg-[#15151F] px-3 py-2 text-sm text-[#F4F4F5]"
              />
            </label>

            <label className="block space-y-1 text-xs">
              <span className="text-[#A1A1AA]">Visibility</span>
              <select
                value={visibility}
                onChange={(e) => setVisibility(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-[#15151F] px-3 py-2 text-sm text-[#F4F4F5]"
              >
                <option value="PUBLIC">Public (listed in directory)</option>
                <option value="PRIVATE">Private (invite link / code only)</option>
              </select>
            </label>

            <label className="block space-y-1 text-xs">
              <span className="text-[#A1A1AA]">Cover Image URL (optional)</span>
              <input
                type="url"
                value={coverUrl}
                onChange={(e) => setCoverUrl(e.target.value)}
                placeholder="https://..."
                className="w-full rounded-xl border border-white/10 bg-[#15151F] px-3 py-2 text-sm text-[#F4F4F5]"
              />
            </label>

            <div className="sm:col-span-3 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="rounded-full px-4 py-2 text-xs text-[#A1A1AA] hover:text-[#F4F4F5] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={creating}
                className="rounded-full bg-[#1ED760] px-5 py-2 text-xs font-bold text-[#0A0A0F] hover:brightness-110 disabled:opacity-50 cursor-pointer"
              >
                {creating ? 'Creating...' : 'Launch Room'}
              </button>
            </div>
          </form>
        )}
      </section>

      {error && (
        <div className="rounded-2xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-300">
          {error}
        </div>
      )}

      {/* Recently Joined Rooms */}
      {recentRooms.length > 0 && (
        <section className="space-y-4">
          <h2 className="text-lg font-bold text-[#F4F4F5]">Recently Joined</h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {recentRooms.map((r) => (
              <RoomCard key={r.id} room={r} onJoin={() => navigate(`/room/${r.code}`)} />
            ))}
          </div>
        </section>
      )}

      {/* Public Rooms Directory */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-[#F4F4F5]">Public Listening Rooms</h2>
            <p className="text-xs text-[#A1A1AA]">Jump straight into an active live session</p>
          </div>
          <div className="flex items-center gap-2">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                loadDirectory(roomSearch);
              }}
              className="relative"
            >
              <Search className="absolute left-3 top-2 h-3.5 w-3.5 text-[#A1A1AA]" />
              <input
                type="text"
                value={roomSearch}
                onChange={(e) => setRoomSearch(e.target.value)}
                placeholder="Search public rooms..."
                className="w-44 sm:w-56 rounded-full border border-white/10 bg-[#15151F] pl-8 pr-3 py-1.5 text-xs text-[#F4F4F5] focus:border-[#1ED760] focus:outline-none"
              />
            </form>
            <button
              type="button"
              onClick={() => loadDirectory(roomSearch)}
              className="rounded-full border border-white/10 bg-[#15151F] px-3 py-1.5 text-xs text-[#A1A1AA] hover:text-[#F4F4F5] cursor-pointer"
            >
              Refresh
            </button>
          </div>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map((n) => (
              <div key={n} className="h-48 animate-pulse rounded-3xl bg-[#15151F]" />
            ))}
          </div>
        ) : publicRooms.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-white/10 bg-[#15151F]/40 py-14 text-center">
            <Music2 className="mx-auto h-9 w-9 text-[#A1A1AA]/60 mb-2" />
            <p className="text-sm font-medium text-[#F4F4F5]">No public rooms live right now</p>
            <p className="text-xs text-[#A1A1AA] mt-1">Create the first room above and invite your friends.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {publicRooms.map((r) => (
              <RoomCard key={r.id} room={r} onJoin={() => navigate(`/room/${r.code}`)} />
            ))}
          </div>
        )}
      </section>
    </main>
  );
}

function RoomCard({ room, onJoin }) {
  return (
    <div className="group flex flex-col justify-between rounded-3xl border border-white/10 bg-[#15151F] p-4 hover:border-[#8B5CF6]/50 transition">
      <div className="flex items-start gap-3.5">
        <img
          src={room.currentTrack?.coverUrl || room.coverUrl}
          alt={room.name}
          className="h-16 w-16 rounded-2xl object-cover shrink-0 bg-[#0A0A0F]"
        />
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1 rounded-full bg-white/5 px-2 py-0.5 font-mono-sync text-[10px] text-[#A1A1AA]">
              {room.visibility === 'PRIVATE' ? (
                <Lock className="h-2.5 w-2.5" />
              ) : (
                <Globe className="h-2.5 w-2.5 text-[#1ED760]" />
              )}
              {room.code}
            </span>
            <span className="inline-flex items-center gap-1 text-xs text-[#A1A1AA]">
              <Users className="h-3.5 w-3.5 text-[#1ED760]" />
              {room.listenersCount}
            </span>
          </div>

          <h3 className="mt-1.5 truncate text-base font-bold text-[#F4F4F5]">{room.name}</h3>
          <p className="truncate text-xs text-[#A1A1AA]">
            Host: {room.host?.name || 'Host'}
          </p>
        </div>
      </div>

      <div className="mt-4 flex items-center justify-between gap-2 border-t border-white/5 pt-3">
        <div className="min-w-0 flex-1">
          {room.currentTrack ? (
            <p className="truncate text-xs text-[#F4F4F5]">
              <span className="text-[#1ED760]">●</span> {room.currentTrack.title} —{' '}
              <span className="text-[#A1A1AA]">{room.currentTrack.artist}</span>
            </p>
          ) : (
            <p className="text-xs text-[#A1A1AA]">Idle · Ready for tracks</p>
          )}
        </div>
        <button
          type="button"
          onClick={onJoin}
          className="shrink-0 rounded-full bg-[#1ED760]/15 border border-[#1ED760]/35 px-3.5 py-1.5 text-xs font-semibold text-[#1ED760] hover:bg-[#1ED760] hover:text-[#0A0A0F] transition cursor-pointer"
        >
          Join
        </button>
      </div>
    </div>
  );
}
