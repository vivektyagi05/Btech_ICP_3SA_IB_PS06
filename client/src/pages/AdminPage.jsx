import { useEffect, useRef, useState } from 'react';
import { ShieldCheck, Trash2, Upload, Ban, Power } from 'lucide-react';
import { api } from '../services/api.js';
import { formatMs } from '../utils/formatTime.js';

export function AdminPage() {
  const [tab, setTab] = useState('tracks');
  const [stats, setStats] = useState(null);
  const [tracks, setTracks] = useState([]);
  const [rooms, setRooms] = useState([]);
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState('');
  const fileInputRef = useRef(null);

  const [form, setForm] = useState({
    title: '',
    artist: '',
    album: '',
    genre: 'Electronic',
    moods: 'energetic, chill',
    source: 'OWN',
    licence: 'CC BY 4.0',
    attribution: '',
    audio: null,
  });

  const loadAll = async () => {
    setLoading(true);
    try {
      const [s, t, r, u] = await Promise.all([
        api.get('/admin/stats'),
        api.get('/admin/tracks?limit=50'),
        api.get('/admin/rooms?limit=30'),
        api.get('/admin/users?limit=50'),
      ]);
      setStats(s);
      setTracks(t.items || []);
      setRooms(r.items || []);
      setUsers(u.items || []);
    } catch (err) {
      setFeedback(err.message || 'Failed to load admin console');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleUpload = async (e) => {
    e.preventDefault();
    if (!form.audio) {
      setFeedback('Select an audio file first.');
      return;
    }
    setFeedback('Uploading & extracting metadata...');
    try {
      const fd = new FormData();
      fd.append('audio', form.audio);
      fd.append('title', form.title);
      fd.append('artist', form.artist);
      fd.append('album', form.album);
      fd.append('genre', form.genre);
      fd.append('moods', form.moods);
      fd.append('source', form.source);
      fd.append('licence', form.licence);
      fd.append('attribution', form.attribution || `${form.artist} — ${form.licence}`);
      await api.post('/admin/tracks', fd);
      setFeedback('Track uploaded to global library.');
      setForm({ ...form, title: '', artist: '', album: '', attribution: '', audio: null });
      if (fileInputRef.current) fileInputRef.current.value = '';
      await loadAll();
    } catch (err) {
      setFeedback(err.message || 'Upload failed');
    }
  };

  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1ED760]">
            <ShieldCheck className="h-4 w-4" /> Platform Administration
          </span>
          <h1 className="mt-1 text-2xl sm:text-3xl font-extrabold text-[#F4F4F5]">Admin Console</h1>
        </div>
        {feedback && (
          <div className="rounded-full border border-[#1ED760]/40 bg-[#1ED760]/10 px-4 py-1.5 text-xs text-[#1ED760]">
            {feedback}
          </div>
        )}
      </div>

      {/* Platform Stats */}
      {stats && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          {[
            { label: 'Users', val: stats.totalUsers },
            { label: 'Active Rooms', val: stats.activeRooms },
            { label: 'Total Rooms', val: stats.totalRooms },
            { label: 'Licensed Tracks', val: stats.totalTracks },
            { label: 'Minutes Listened', val: stats.totalMinutesListened },
          ].map((c) => (
            <div key={c.label} className="rounded-2xl border border-white/10 bg-[#15151F] p-4">
              <p className="text-xs text-[#A1A1AA]">{c.label}</p>
              <p className="mt-1 font-mono-sync text-2xl font-bold text-[#F4F4F5]">{c.val}</p>
            </div>
          ))}
        </div>
      )}

      {/* Upload Form */}
      <form
        onSubmit={handleUpload}
        className="rounded-3xl border border-white/10 bg-[#15151F] p-5 space-y-4"
      >
        <div className="flex items-center gap-2 text-sm font-bold text-[#F4F4F5]">
          <Upload className="h-4 w-4 text-[#1ED760]" />
          <span>Upload Licensed Track to Global Library</span>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <input
            type="text"
            placeholder="Track Title *"
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
            required
            className="rounded-xl border border-white/10 bg-[#0A0A0F] px-3 py-2 text-xs text-[#F4F4F5]"
          />
          <input
            type="text"
            placeholder="Artist *"
            value={form.artist}
            onChange={(e) => setForm({ ...form, artist: e.target.value })}
            required
            className="rounded-xl border border-white/10 bg-[#0A0A0F] px-3 py-2 text-xs text-[#F4F4F5]"
          />
          <input
            type="text"
            placeholder="Genre (e.g. Lo-fi) *"
            value={form.genre}
            onChange={(e) => setForm({ ...form, genre: e.target.value })}
            required
            className="rounded-xl border border-white/10 bg-[#0A0A0F] px-3 py-2 text-xs text-[#F4F4F5]"
          />
          <input
            type="text"
            placeholder="Moods (comma separated)"
            value={form.moods}
            onChange={(e) => setForm({ ...form, moods: e.target.value })}
            className="rounded-xl border border-white/10 bg-[#0A0A0F] px-3 py-2 text-xs text-[#F4F4F5]"
          />
          <select
            value={form.source}
            onChange={(e) => setForm({ ...form, source: e.target.value })}
            className="rounded-xl border border-white/10 bg-[#0A0A0F] px-3 py-2 text-xs text-[#F4F4F5]"
          >
            <option value="OWN">OWN</option>
            <option value="JAMENDO">JAMENDO</option>
            <option value="FMA">FMA</option>
            <option value="PIXABAY">PIXABAY</option>
          </select>
          <input
            type="text"
            placeholder="Licence (Required, e.g. CC BY 4.0) *"
            value={form.licence}
            onChange={(e) => setForm({ ...form, licence: e.target.value })}
            required
            className="rounded-xl border border-white/10 bg-[#0A0A0F] px-3 py-2 text-xs text-[#F4F4F5]"
          />
          <input
            type="text"
            placeholder="Attribution text"
            value={form.attribution}
            onChange={(e) => setForm({ ...form, attribution: e.target.value })}
            className="rounded-xl border border-white/10 bg-[#0A0A0F] px-3 py-2 text-xs text-[#F4F4F5] sm:col-span-2"
          />
          <input
            ref={fileInputRef}
            type="file"
            accept="audio/*"
            onChange={(e) => setForm({ ...form, audio: e.target.files?.[0] || null })}
            required
            className="text-xs text-[#A1A1AA] self-center"
          />
        </div>

        <button
          type="submit"
          className="rounded-full bg-[#1ED760] px-5 py-2 text-xs font-bold text-[#0A0A0F] hover:brightness-110 cursor-pointer"
        >
          Upload Track
        </button>
      </form>

      {/* Tabs */}
      <div className="flex gap-2">
        {['tracks', 'rooms', 'users'].map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            className={`rounded-full px-4 py-1.5 text-xs font-semibold capitalize cursor-pointer ${
              tab === t
                ? 'bg-[#8B5CF6] text-white'
                : 'border border-white/10 bg-[#15151F] text-[#A1A1AA]'
            }`}
          >
            {t}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="h-48 animate-pulse rounded-3xl bg-[#15151F]" />
      ) : (
        <div className="overflow-x-auto rounded-3xl border border-white/10 bg-[#15151F] p-4">
          {tab === 'tracks' && (
            <table className="w-full text-left text-xs">
              <thead className="border-b border-white/10 text-[#A1A1AA]">
                <tr>
                  <th className="py-2 pr-3">Title</th>
                  <th className="py-2 pr-3">Artist</th>
                  <th className="py-2 pr-3">Genre</th>
                  <th className="py-2 pr-3">Duration</th>
                  <th className="py-2 pr-3">Licence</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {tracks.map((t) => (
                  <tr key={t._id}>
                    <td className="py-2.5 pr-3 font-medium text-[#F4F4F5]">{t.title}</td>
                    <td className="py-2.5 pr-3 text-[#A1A1AA]">{t.artist}</td>
                    <td className="py-2.5 pr-3">{t.genre}</td>
                    <td className="py-2.5 pr-3 font-mono-sync">{formatMs(t.durationMs)}</td>
                    <td className="py-2.5 pr-3 text-[#1ED760]">{t.licence.split(' (')[0]}</td>
                    <td className="py-2.5 pr-3">
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await api.patch(`/admin/tracks/${t._id}`, { isActive: !t.isActive });
                            setFeedback(`Track ${!t.isActive ? 'activated' : 'disabled'}.`);
                            await loadAll();
                          } catch (err) {
                            setFeedback(err.message || 'Failed to update track');
                          }
                        }}
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium cursor-pointer ${
                          t.isActive
                            ? 'bg-[#1ED760]/15 text-[#1ED760]'
                            : 'bg-white/10 text-[#A1A1AA]'
                        }`}
                      >
                        {t.isActive ? 'Active' : 'Disabled'}
                      </button>
                    </td>
                    <td className="py-2.5 text-right">
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await api.del(`/admin/tracks/${t._id}`);
                            setFeedback('Track deleted.');
                            await loadAll();
                          } catch (err) {
                            setFeedback(err.message || 'Failed to delete track');
                          }
                        }}
                        className="rounded-full p-1.5 text-rose-400 hover:bg-rose-500/15 cursor-pointer"
                        title="Delete track"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {tab === 'rooms' && (
            <table className="w-full text-left text-xs">
              <thead className="border-b border-white/10 text-[#A1A1AA]">
                <tr>
                  <th className="py-2 pr-3">Code</th>
                  <th className="py-2 pr-3">Room</th>
                  <th className="py-2 pr-3">Host</th>
                  <th className="py-2 pr-3">Visibility</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {rooms.map((r) => (
                  <tr key={r._id}>
                    <td className="py-2.5 pr-3 font-mono-sync text-[#1ED760]">{r.code}</td>
                    <td className="py-2.5 pr-3 font-medium">{r.name}</td>
                    <td className="py-2.5 pr-3 text-[#A1A1AA]">{r.hostId?.name}</td>
                    <td className="py-2.5 pr-3">{r.visibility}</td>
                    <td className="py-2.5 pr-3">{r.status}</td>
                    <td className="py-2.5 text-right">
                      {r.status === 'ACTIVE' && (
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await api.del(`/admin/rooms/${r.code}`);
                              setFeedback(`Room ${r.code} closed.`);
                              await loadAll();
                            } catch (err) {
                              setFeedback(err.message || 'Failed to close room');
                            }
                          }}
                          className="inline-flex items-center gap-1 rounded-full bg-rose-500/15 px-2.5 py-1 text-rose-300 cursor-pointer"
                        >
                          <Power className="h-3 w-3" /> Close
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {tab === 'users' && (
            <table className="w-full text-left text-xs">
              <thead className="border-b border-white/10 text-[#A1A1AA]">
                <tr>
                  <th className="py-2 pr-3">Name</th>
                  <th className="py-2 pr-3">Email</th>
                  <th className="py-2 pr-3">Role</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {users.map((u) => (
                  <tr key={u._id}>
                    <td className="py-2.5 pr-3 font-medium">{u.name}</td>
                    <td className="py-2.5 pr-3 text-[#A1A1AA]">{u.email}</td>
                    <td className="py-2.5 pr-3">{u.role}</td>
                    <td className="py-2.5 pr-3">
                      {u.isBanned ? (
                        <span className="text-rose-400">Banned</span>
                      ) : (
                        <span className="text-[#1ED760]">Active</span>
                      )}
                    </td>
                    <td className="py-2.5 text-right">
                      {u.role !== 'ADMIN' && (
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await api.patch(`/admin/users/${u._id}/ban`, { isBanned: !u.isBanned });
                              setFeedback(`User ${u.isBanned ? 'unbanned' : 'banned'}.`);
                              await loadAll();
                            } catch (err) {
                              setFeedback(err.message || 'Failed to update user');
                            }
                          }}
                          className="inline-flex items-center gap-1 rounded-full border border-white/10 px-2.5 py-1 hover:bg-white/10 cursor-pointer"
                        >
                          <Ban className="h-3 w-3" /> {u.isBanned ? 'Unban' : 'Ban'}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </main>
  );
}
