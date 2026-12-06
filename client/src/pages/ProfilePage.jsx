import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Clock, Disc3, Music, User } from 'lucide-react';
import { api } from '../services/api.js';
import { formatMs } from '../utils/formatTime.js';

export function ProfilePage() {
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    api
      .get('/users/me/stats')
      .then((data) => setStats(data))
      .catch((err) => setError(err.message || 'Unable to load stats'))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <main className="mx-auto max-w-5xl px-4 py-8 space-y-6">
        <div className="h-32 animate-pulse rounded-3xl bg-[#15151F]" />
        <div className="h-64 animate-pulse rounded-3xl bg-[#15151F]" />
      </main>
    );
  }

  if (error) {
    return (
      <main className="mx-auto max-w-5xl px-4 py-8">
        <div className="rounded-2xl border border-rose-500/40 bg-rose-500/10 p-4 text-sm text-rose-300">
          {error}
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6 space-y-8">
      {/* Header Card */}
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-white/10 bg-[#15151F] p-6">
        <div className="flex items-center gap-4">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-[#1ED760] to-[#8B5CF6] text-[#0A0A0F]">
            <User className="h-7 w-7" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-[#F4F4F5]">{stats?.user?.name}</h1>
            <p className="text-xs text-[#A1A1AA]">{stats?.user?.email}</p>
          </div>
        </div>

        <div className="flex gap-4">
          <div className="rounded-2xl border border-white/10 bg-[#0A0A0F] px-4 py-3 text-center">
            <p className="flex items-center justify-center gap-1 text-xs text-[#A1A1AA]">
              <Clock className="h-3.5 w-3.5 text-[#1ED760]" /> Minutes
            </p>
            <p className="mt-1 font-mono-sync text-xl font-bold text-[#F4F4F5]">
              {stats?.minutesListened ?? 0}
            </p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-[#0A0A0F] px-4 py-3 text-center">
            <p className="flex items-center justify-center gap-1 text-xs text-[#A1A1AA]">
              <Music className="h-3.5 w-3.5 text-[#8B5CF6]" /> Tracks
            </p>
            <p className="mt-1 font-mono-sync text-xl font-bold text-[#F4F4F5]">
              {stats?.tracksPlayed ?? 0}
            </p>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        {/* Top Tracks */}
        <section className="rounded-3xl border border-white/10 bg-[#15151F] p-5 space-y-4">
          <h2 className="text-base font-bold text-[#F4F4F5]">Top Tracks</h2>
          {!stats?.topTracks?.length ? (
            <p className="py-8 text-center text-xs text-[#A1A1AA]">
              Join a room and listen to build your top tracks list.
            </p>
          ) : (
            <div className="space-y-2.5">
              {stats.topTracks.map((t) => (
                <div
                  key={t._id}
                  className="flex items-center justify-between gap-3 rounded-2xl bg-[#0A0A0F]/80 p-2.5"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <img src={t.coverUrl} alt={t.title} className="h-10 w-10 rounded-xl object-cover" />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-[#F4F4F5]">{t.title}</p>
                      <p className="truncate text-xs text-[#A1A1AA]">
                        {t.artist} · {formatMs(t.durationMs)}
                      </p>
                    </div>
                  </div>
                  <span className="shrink-0 rounded-full bg-[#1ED760]/15 px-2.5 py-0.5 font-mono-sync text-xs text-[#1ED760]">
                    {t.playCount}×
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Rooms Joined */}
        <section className="rounded-3xl border border-white/10 bg-[#15151F] p-5 space-y-4">
          <h2 className="text-base font-bold text-[#F4F4F5]">Rooms Joined</h2>
          {!stats?.roomsJoined?.length ? (
            <p className="py-8 text-center text-xs text-[#A1A1AA]">No rooms joined yet.</p>
          ) : (
            <div className="space-y-2.5">
              {stats.roomsJoined.map((r) => (
                <div
                  key={r._id}
                  className="flex items-center justify-between gap-3 rounded-2xl bg-[#0A0A0F]/80 p-2.5"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Disc3 className="h-5 w-5 text-[#8B5CF6] shrink-0" />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-[#F4F4F5]">{r.name}</p>
                      <p className="font-mono-sync text-[11px] text-[#A1A1AA]">
                        {r.code} · {r.status}
                      </p>
                    </div>
                  </div>
                  {r.status === 'ACTIVE' && (
                    <Link
                      to={`/room/${r.code}`}
                      className="rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-[#F4F4F5] hover:bg-[#1ED760] hover:text-[#0A0A0F]"
                    >
                      Rejoin
                    </Link>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
