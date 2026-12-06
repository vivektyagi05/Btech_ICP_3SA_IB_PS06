import { create } from 'zustand';

export const useRoomStore = create((set, get) => ({
  room: null,
  myRole: 'LISTENER',
  members: [],
  queue: [],
  queueVersion: 0,
  playback: {
    trackId: null,
    track: null,
    addedBy: null,
    addedByName: '',
    isPlaying: false,
    positionMs: 0,
    updatedAtServer: 0,
    version: 0,
  },
  skipProgress: { votes: 0, needed: 1, voters: [] },
  messages: [],
  reactions: [],
  typingUsers: [],
  diagnostics: [],
  notices: [],
  driftInfo: { driftMs: 0, mode: 'IDLE', rate: 1.0, expectedMs: 0 },
  clockStats: { offsetMs: 0, rttMs: 0, lastSyncedAt: 0 },
  autoplayBlocked: false,
  isBuffering: false,
  kickedReason: null,
  closedReason: null,

  setSnapshot: (snapshot, userId) => {
    const members = snapshot.members || [];
    const me = members.find((m) => m.userId === userId);
    set({
      room: snapshot.room,
      myRole: snapshot.myRole || me?.role || 'LISTENER',
      members,
      queue: snapshot.queue || [],
      queueVersion: snapshot.queueVersion || 1,
      playback: snapshot.playback || get().playback,
      skipProgress: snapshot.skipProgress || { votes: 0, needed: 1, voters: [] },
      kickedReason: null,
      closedReason: null,
    });
  },

  applyPlaybackState: (nextPlayback) => {
    const cur = get().playback;
    // Ignore stale/out-of-order events per PS06 Section 11
    if (cur && nextPlayback.version < cur.version) {
      return false;
    }
    set({ playback: nextPlayback });
    return true;
  },

  applyQueueUpdate: ({ queue, queueVersion }) => {
    if (queueVersion < get().queueVersion) return;
    set({ queue, queueVersion });
  },

  setMembersUpdate: ({ members, hostId, skipProgress, notice }, userId) => {
    const me = members.find((m) => m.userId === userId);
    set((state) => ({
      members,
      myRole: me?.role || state.myRole,
      room: state.room && hostId ? { ...state.room, hostId } : state.room,
      skipProgress: skipProgress || state.skipProgress,
      notices: notice
        ? [...state.notices.slice(-4), { id: Date.now(), text: notice }]
        : state.notices,
    }));
  },

  setSettingsUpdate: ({ visibility, settings, skipProgress }) => {
    set((state) => ({
      room: state.room ? { ...state.room, visibility, settings } : state.room,
      skipProgress: skipProgress || state.skipProgress,
    }));
  },

  setSkipProgress: (skipProgress) => set({ skipProgress }),
  setMessages: (messages) => set({ messages }),
  addMessage: (msg) => set((state) => ({ messages: [...state.messages.slice(-99), msg] })),

  addReaction: (reaction) => {
    set((state) => ({ reactions: [...state.reactions.slice(-18), reaction] }));
    setTimeout(() => {
      set((state) => ({
        reactions: state.reactions.filter((r) => r.id !== reaction.id),
      }));
    }, 2200);
  },

  setTypingUser: ({ userId, name, isTyping }) => {
    set((state) => {
      const filtered = state.typingUsers.filter((u) => u.userId !== userId);
      return {
        typingUsers: isTyping ? [...filtered, { userId, name }] : filtered,
      };
    });
  },

  setDiagnostics: (diagnostics) => set({ diagnostics }),
  setDriftInfo: (driftInfo) => set({ driftInfo }),
  setClockStats: (clockStats) => set({ clockStats }),
  setAutoplayBlocked: (autoplayBlocked) => set({ autoplayBlocked }),
  setBuffering: (isBuffering) => set({ isBuffering }),
  setKickedReason: (kickedReason) => set({ kickedReason }),
  setClosedReason: (closedReason) => set({ closedReason }),

  resetRoom: () =>
    set({
      room: null,
      myRole: 'LISTENER',
      members: [],
      queue: [],
      queueVersion: 0,
      playback: {
        trackId: null,
        track: null,
        addedBy: null,
        addedByName: '',
        isPlaying: false,
        positionMs: 0,
        updatedAtServer: 0,
        version: 0,
      },
      skipProgress: { votes: 0, needed: 1, voters: [] },
      messages: [],
      reactions: [],
      typingUsers: [],
      diagnostics: [],
      notices: [],
      driftInfo: { driftMs: 0, mode: 'IDLE', rate: 1.0, expectedMs: 0 },
      autoplayBlocked: false,
      isBuffering: false,
      kickedReason: null,
      closedReason: null,
    }),
}));
