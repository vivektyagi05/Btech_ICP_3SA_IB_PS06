import { useEffect, useState } from 'react';
import {
  DndContext,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  ArrowBigUp,
  GripVertical,
  Music,
  Play,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { api } from '../services/api.js';
import { formatMs } from '../utils/formatTime.js';

function SortableQueueItem({ item, canReorder, canRemove, userId, onVote, onRemove }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: item._id,
    disabled: !canReorder,
  });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  const track = item.trackId;
  const hasVoted = (item.votes || []).includes(userId);

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`flex items-center gap-3 rounded-2xl border border-white/10 bg-[#0A0A0F]/70 p-2.5 transition ${
        isDragging ? 'opacity-70 ring-2 ring-[#8B5CF6]' : 'hover:border-white/20'
      }`}
    >
      {canReorder && (
        <button
          type="button"
          {...attributes}
          {...listeners}
          aria-label="Drag to reorder"
          className="cursor-grab text-[#A1A1AA] hover:text-[#F4F4F5] active:cursor-grabbing"
        >
          <GripVertical className="h-4 w-4" />
        </button>
      )}

      <img
        src={track?.coverUrl}
        alt={track?.title}
        className="h-11 w-11 rounded-xl object-cover shrink-0 bg-[#15151F]"
      />

      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold text-[#F4F4F5]">{track?.title}</p>
        <p className="truncate text-xs text-[#A1A1AA]">
          {track?.artist} · {formatMs(track?.durationMs)}
        </p>
        <p className="truncate text-[11px] text-[#A1A1AA]/75">
          Added by <span className="text-[#DDD6FE]">{item.addedByName || 'Member'}</span>
        </p>
      </div>

      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => onVote(item._id)}
          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold transition cursor-pointer ${
            hasVoted
              ? 'border-[#1ED760]/50 bg-[#1ED760]/20 text-[#1ED760]'
              : 'border-white/10 bg-white/5 text-[#A1A1AA] hover:text-[#F4F4F5]'
          }`}
          title="Toggle vote"
        >
          <ArrowBigUp className={`h-4 w-4 ${hasVoted ? 'fill-current' : ''}`} />
          <span>{item.votes?.length || 0}</span>
        </button>

        {canRemove && (
          <button
            type="button"
            onClick={() => onRemove(item._id)}
            aria-label="Remove from queue"
            className="rounded-full p-1.5 text-[#A1A1AA] hover:bg-rose-500/15 hover:text-rose-400 transition cursor-pointer"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        )}
      </div>
    </div>
  );
}

export function QueuePanel({
  roomCode,
  queue,
  myRole,
  whoCanAdd,
  userId,
  isGuest,
  onAddTrack,
  onVote,
  onRemove,
  onReorder,
  onPlayNow,
}) {
  const [search, setSearch] = useState('');
  const [catalog, setCatalog] = useState([]);
  const [vibes, setVibes] = useState([]);
  const [showAdd, setShowAdd] = useState(false);
  const [showUpload, setShowUpload] = useState(false);
  const [loadingCatalog, setLoadingCatalog] = useState(false);
  const [uploadStatus, setUploadStatus] = useState('');
  const [uploadForm, setUploadForm] = useState({
    title: '',
    artist: '',
    genre: 'Lo-fi',
    licence: 'CC BY 4.0',
    audio: null,
  });

  const canReorder = myRole === 'HOST' || myRole === 'DJ';
  const canAdd =
    myRole === 'HOST' ||
    (myRole === 'DJ' && whoCanAdd !== 'HOST_ONLY') ||
    (myRole === 'LISTENER' && whoCanAdd === 'ALL');

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));

  const fetchTracks = async (q = '') => {
    setLoadingCatalog(true);
    try {
      const data = await api.get(`/tracks?limit=15&roomCode=${roomCode}&search=${encodeURIComponent(q)}`);
      setCatalog(data.items || []);
    } catch {
      setCatalog([]);
    } finally {
      setLoadingCatalog(false);
    }
  };

  const fetchVibes = async () => {
    try {
      const data = await api.get(`/rooms/${roomCode}/vibe-suggestions`);
      setVibes(data.items || []);
    } catch {
      setVibes([]);
    }
  };

  useEffect(() => {
    if (showAdd) {
      fetchTracks(search);
      fetchVibes();
    }
  }, [showAdd, roomCode]);

  const handleDragEnd = (event) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = queue.findIndex((q) => q._id === active.id);
    const newIndex = queue.findIndex((q) => q._id === over.id);
    if (oldIndex < 0 || newIndex < 0) return;
    const reordered = arrayMove(queue, oldIndex, newIndex);
    onReorder(reordered.map((q) => q._id));
  };

  const handleRoomUpload = async (e) => {
    e.preventDefault();
    if (!uploadForm.audio) {
      setUploadStatus('Please choose an audio file.');
      return;
    }
    setUploadStatus('Uploading...');
    try {
      const fd = new FormData();
      fd.append('audio', uploadForm.audio);
      fd.append('title', uploadForm.title);
      fd.append('artist', uploadForm.artist);
      fd.append('genre', uploadForm.genre);
      fd.append('licence', uploadForm.licence);
      const res = await api.post(`/rooms/${roomCode}/tracks`, fd);
      setUploadStatus('Uploaded! Added to room library.');
      setUploadForm({ title: '', artist: '', genre: 'Lo-fi', licence: 'CC BY 4.0', audio: null });
      setShowUpload(false);
      await fetchTracks(search);
      if (res?.track?._id) onAddTrack(res.track._id);
    } catch (err) {
      setUploadStatus(err.message);
    }
  };

  return (
    <div className="flex flex-col gap-4 rounded-3xl border border-white/10 bg-[#15151F]/90 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-base font-bold text-[#F4F4F5]">Shared Queue ({queue.length})</h3>
          <p className="text-xs text-[#A1A1AA]">Ordered by votes, then time added</p>
        </div>

        <div className="flex items-center gap-2">
          {myRole === 'HOST' && !isGuest && (
            <button
              type="button"
              onClick={() => setShowUpload((v) => !v)}
              className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-[#F4F4F5] hover:bg-white/10 transition cursor-pointer"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>Upload</span>
            </button>
          )}
          <button
            type="button"
            disabled={!canAdd}
            onClick={() => setShowAdd((v) => !v)}
            className="inline-flex items-center gap-1 rounded-full bg-[#1ED760] px-3 py-1.5 text-xs font-bold text-[#0A0A0F] disabled:opacity-40 hover:brightness-110 transition cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>{showAdd ? 'Close Search' : 'Add Song'}</span>
          </button>
        </div>
      </div>

      {/* Host Private Library Upload (PS06 Section 5) */}
      {showUpload && myRole === 'HOST' && (
        <form onSubmit={handleRoomUpload} className="rounded-2xl border border-[#8B5CF6]/30 bg-[#0A0A0F] p-3.5 space-y-2.5">
          <p className="text-xs font-semibold text-[#DDD6FE]">Upload Private Room Track (Licensed)</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input
              type="text"
              placeholder="Track title"
              value={uploadForm.title}
              onChange={(e) => setUploadForm({ ...uploadForm, title: e.target.value })}
              className="rounded-xl border border-white/10 bg-[#15151F] px-3 py-1.5 text-xs text-[#F4F4F5]"
              required
            />
            <input
              type="text"
              placeholder="Artist name"
              value={uploadForm.artist}
              onChange={(e) => setUploadForm({ ...uploadForm, artist: e.target.value })}
              className="rounded-xl border border-white/10 bg-[#15151F] px-3 py-1.5 text-xs text-[#F4F4F5]"
              required
            />
            <input
              type="text"
              placeholder="Licence (e.g. CC BY 4.0)"
              value={uploadForm.licence}
              onChange={(e) => setUploadForm({ ...uploadForm, licence: e.target.value })}
              className="rounded-xl border border-white/10 bg-[#15151F] px-3 py-1.5 text-xs text-[#F4F4F5]"
              required
            />
            <input
              type="file"
              accept="audio/*"
              onChange={(e) => setUploadForm({ ...uploadForm, audio: e.target.files?.[0] || null })}
              className="text-xs text-[#A1A1AA]"
              required
            />
          </div>
          {uploadStatus && <p className="text-xs text-[#1ED760]">{uploadStatus}</p>}
          <button
            type="submit"
            className="rounded-full bg-[#8B5CF6] px-4 py-1.5 text-xs font-semibold text-white hover:brightness-110 cursor-pointer"
          >
            Upload & Add to Queue
          </button>
        </form>
      )}

      {/* Search Library & Vibe Suggestions Drawer */}
      {showAdd && (
        <div className="rounded-2xl border border-white/10 bg-[#0A0A0F]/90 p-3.5 space-y-3">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              fetchTracks(search);
            }}
            className="flex gap-2"
          >
            <div className="relative flex-1">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-[#A1A1AA]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search licensed tracks by title, artist, genre..."
                className="w-full rounded-xl border border-white/10 bg-[#15151F] pl-9 pr-3 py-2 text-xs text-[#F4F4F5] focus:border-[#1ED760] focus:outline-none"
              />
            </div>
            <button
              type="submit"
              className="rounded-xl bg-white/10 px-3 text-xs font-semibold text-[#F4F4F5] hover:bg-white/15 cursor-pointer"
            >
              Search
            </button>
          </form>

          {vibes.length > 0 && (
            <div className="space-y-1.5">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#C4B5FD]">
                <Sparkles className="h-3.5 w-3.5" />
                <span>AI Vibe Suggestions</span>
              </div>
              <div className="flex gap-2 overflow-x-auto pb-1">
                {vibes.slice(0, 4).map(({ track, reason }) => (
                  <button
                    key={track._id}
                    type="button"
                    onClick={() => onAddTrack(track._id)}
                    title={reason}
                    className="flex shrink-0 items-center gap-2 rounded-xl border border-[#8B5CF6]/30 bg-[#8B5CF6]/10 px-2.5 py-1.5 text-left hover:bg-[#8B5CF6]/20 transition cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5 text-[#C4B5FD]" />
                    <div className="max-w-[140px]">
                      <p className="truncate text-xs font-medium text-[#F4F4F5]">{track.title}</p>
                      <p className="truncate text-[10px] text-[#A1A1AA]">{track.artist}</p>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="max-h-56 space-y-1.5 overflow-y-auto pr-1">
            {loadingCatalog ? (
              <p className="py-4 text-center text-xs text-[#A1A1AA]">Searching library…</p>
            ) : catalog.length === 0 ? (
              <p className="py-4 text-center text-xs text-[#A1A1AA]">No matching licensed tracks found.</p>
            ) : (
              catalog.map((t) => (
                <div
                  key={t._id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-white/5 bg-[#15151F]/80 p-2"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <img src={t.coverUrl} alt={t.title} className="h-9 w-9 rounded-lg object-cover" />
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-[#F4F4F5]">{t.title}</p>
                      <p className="truncate text-[11px] text-[#A1A1AA]">
                        {t.artist} · {t.genre} · {formatMs(t.durationMs)}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {canReorder && (
                      <button
                        type="button"
                        onClick={() => onPlayNow(t._id)}
                        title="Play immediately"
                        className="rounded-full bg-white/10 p-1.5 text-[#1ED760] hover:bg-[#1ED760]/20 cursor-pointer"
                      >
                        <Play className="h-3.5 w-3.5 fill-current" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onAddTrack(t._id)}
                      className="rounded-full bg-[#1ED760]/15 border border-[#1ED760]/30 px-2.5 py-1 text-[11px] font-semibold text-[#1ED760] hover:bg-[#1ED760]/25 cursor-pointer"
                    >
                      + Queue
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Queue List */}
      {queue.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-white/10 py-10 text-center">
          <Music className="h-8 w-8 text-[#A1A1AA]/60 mb-2" />
          <p className="text-sm font-medium text-[#F4F4F5]">Queue is empty</p>
          <p className="text-xs text-[#A1A1AA] mt-0.5">
            {canAdd ? 'Click "Add Song" to line up the next track.' : 'Waiting for Host or DJ to add tracks.'}
          </p>
        </div>
      ) : (
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
          <SortableContext items={queue.map((q) => q._id)} strategy={verticalListSortingStrategy}>
            <div className="space-y-2">
              {queue.map((item) => {
                const canRemove = canReorder || item.addedBy === userId;
                return (
                  <SortableQueueItem
                    key={item._id}
                    item={item}
                    canReorder={canReorder}
                    canRemove={canRemove}
                    userId={userId}
                    onVote={onVote}
                    onRemove={onRemove}
                  />
                );
              })}
            </div>
          </SortableContext>
        </DndContext>
      )}
    </div>
  );
}
