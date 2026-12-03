import { useEffect, useRef, useState } from 'react';
import { Play, Square, Search, ShieldCheck } from 'lucide-react';
import { api, resolveStreamEndpoint } from '../services/api.js';
import { formatMs } from '../utils/formatTime.js';

const DEFAULT_MOODS = ['ALL', 'chill', 'late-night', 'focus', 'energetic', 'groove', 'calm', 'smooth'];

export function LibraryPage() {
  const [tracks, setTracks] = useState([]);
  const [genres, setGenres] = useState([]);
  const [moods, setMoods] = useState(DEFAULT_MOODS);
  const [search, setSearch] = useState('');
  const [genre, setGenre] = useState('ALL');
  const [mood, setMood] = useState('ALL');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [previewId, setPreviewId] = useState(null);

  const previewAudioRef = useRef(new Audio());
  const previewTimerRef = useRef(null);

  const fetchCatalog = async () => {
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams({
        limit: '50',
        search,
        genre,
        mood,
      });
      const data = await api.get(`/tracks?${qs.toString()}`);
      setTracks(data.items || []);
      if (data.genres) setGenres(['ALL', ...data.genres]);
      if (data.moods?.length) setMoods(['ALL', ...data.moods]);
    } catch (err) {
      setError(err.message || 'Unable to load music library');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const audio = previewAudioRef.current;
    const onStop = () => setPreviewId(null);
    audio.addEventListener('ended', onStop);
    audio.addEventListener('error', onStop);
    fetchCatalog();
    return () => {
      audio.removeEventListener('ended', onStop);
      audio.removeEventListener('error', onStop);
      clearTimeout(previewTimerRef.current);
      audio.pause();
    };
  }, [genre, mood]);

  const stopPreview = () => {
    clearTimeout(previewTimerRef.current);
    previewAudioRef.current.pause();
    setPreviewId(null);
  };

  const handleTogglePreview = async (track) => {
    if (previewId === track._id) {
      stopPreview();
      return;
    }
    stopPreview();
    try {
      const tokenData = await api.get(`/tracks/${track._id}/stream-token`);
      const url = resolveStreamEndpoint(tokenData.streamUrl);
      const audio = previewAudioRef.current;
      audio.src = url;
      audio.currentTime = 0;
      await audio.play();
      setPreviewId(track._id);
      // 10-second preview limit per PS06 Page 3
      previewTimerRef.current = setTimeout(() => {
        stopPreview();
      }, 10000);
    } catch (err) {
      setError(err.message || 'Unable to preview track');
    }
  };

  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1ED760]">
            <ShieldCheck className="h-4 w-4" />
            100% Licensed Creative Commons & Original Tracks
          </span>
          <h1 className="mt-1 text-2xl sm:text-3xl font-extrabold text-[#F4F4F5]">Music Library</h1>
          <p className="text-xs text-[#A1A1AA]">
            Browse verified tracks with stored licences and 10-second previews.
          </p>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            fetchCatalog();
          }}
          className="flex gap-2 w-full sm:w-auto"
        >
          <div className="relative flex-1 sm:w-72">
            <Search className="absolute left-3.5 top-2.5 h-4 w-4 text-[#A1A1AA]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search title or artist..."
              className="w-full rounded-full border border-white/10 bg-[#15151F] pl-10 pr-4 py-2 text-sm text-[#F4F4F5] focus:border-[#1ED760] focus:outline-none"
            />
          </div>
          <button
            type="submit"
            className="rounded-full bg-[#1ED760] px-4 py-2 text-xs font-bold text-[#0A0A0F] hover:brightness-110 cursor-pointer"
          >
            Search
          </button>
        </form>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2">
        {(genres.length ? genres : ['ALL', 'Lo-fi', 'Electronic', 'Ambient', 'Indie Rock', 'Jazz']).map((g) => (
          <button
            key={g}
            type="button"
            onClick={() => setGenre(g)}
            className={`rounded-full px-3 py-1 text-xs font-medium transition cursor-pointer ${
              genre === g
                ? 'bg-[#1ED760] text-[#0A0A0F] font-bold'
                : 'border border-white/10 bg-[#15151F] text-[#A1A1AA] hover:text-[#F4F4F5]'
            }`}
          >
            {g}
          </button>
        ))}

        <select
          value={mood}
          onChange={(e) => setMood(e.target.value)}
          aria-label="Filter by mood"
          className="ml-auto rounded-full border border-white/10 bg-[#15151F] px-3 py-1 text-xs text-[#F4F4F5]"
        >
          {moods.map((m) => (
            <option key={m} value={m}>
              Mood: {m}
            </option>
          ))}
        </select>
      </div>

      {error && (
        <div className="rounded-2xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-300">
          {error}
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <div key={n} className="h-32 animate-pulse rounded-2xl bg-[#15151F]" />
          ))}
        </div>
      ) : tracks.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-white/10 py-14 text-center text-sm text-[#A1A1AA]">
          No tracks matched your filters.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {tracks.map((track) => {
            const isPreviewing = previewId === track._id;
            return (
              <div
                key={track._id}
                className="flex flex-col justify-between rounded-2xl border border-white/10 bg-[#15151F] p-4 hover:border-white/20 transition"
              >
                <div className="flex items-start gap-3">
                  <img
                    src={track.coverUrl}
                    alt={track.title}
                    className="h-16 w-16 rounded-xl object-cover shrink-0 bg-[#0A0A0F]"
                  />
                  <div className="min-w-0 flex-1">
                    <h3 className="truncate text-sm font-bold text-[#F4F4F5]">{track.title}</h3>
                    <p className="truncate text-xs text-[#A1A1AA]">{track.artist}</p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                      <span className="rounded-full bg-[#8B5CF6]/20 px-2 py-0.5 text-[10px] text-[#DDD6FE]">
                        {track.genre}
                      </span>
                      <span className="font-mono-sync text-[10px] text-[#A1A1AA]">
                        {formatMs(track.durationMs)}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="mt-3 flex items-center justify-between gap-2 border-t border-white/5 pt-3">
                  <span className="truncate text-[11px] text-[#A1A1AA]" title={track.attribution}>
                    {track.source} · {track.licence.split(' (')[0]}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleTogglePreview(track)}
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition cursor-pointer shrink-0 ${
                      isPreviewing
                        ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                        : 'bg-white/10 text-[#F4F4F5] hover:bg-[#1ED760] hover:text-[#0A0A0F]'
                    }`}
                  >
                    {isPreviewing ? (
                      <>
                        <Square className="h-3 w-3 fill-current" />
                        <span>Stop (10s)</span>
                      </>
                    ) : (
                      <>
                        <Play className="h-3 w-3 fill-current" />
                        <span>Preview 10s</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </main>
  );
}
