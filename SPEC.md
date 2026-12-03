# PulseJam — Technical Specification & Architecture (PS06)

> **Product Identity:** PulseJam — Collaborative Real-Time Listening Rooms (original branding; zero Spotify branding).  
> **Primary Reference:** W3Grads PS06 End-Term Examination (17-page PDF).

---

## 1. System Architecture

```text
+-------------------------------------------------------------------+
|                        Client (React + Vite)                      |
|  Pages: /, /room/:code, /library, /me, /admin, /login, /register  |
|  State: Zustand (authStore, roomStore)                             |
|  Sync Engine: clock.js (6-sample NTP) -> driftLoop.js (1s loop)   |
|  Audio: player.js (HTML5 Audio + Web Audio AnalyserNode + preload)|
|  Transport: REST (/api/v1, Bearer JWT) + Socket.io Client         |
+---------------------------------+---------------------------------+
                                  |
                         HTTPS + WebSockets
                                  |
+---------------------------------v---------------------------------+
|                  Backend (Node.js + Express + Socket.io)          |
|  REST API: /api/v1/{auth, rooms, tracks, users, admin}            |
|  Middlewares: Helmet, CORS, Rate Limit, Zod, JWT Auth, Role Guard |
|  Services: room.manager.js, playback.service.js, queue.service.js |
|            stream.service.js, vibe.service.js                     |
|  Realtime Handlers: room, playback, queue, chat                   |
|  Authoritative Timers: Server-side track-end & 10m empty room     |
+---------------------------------+---------------------------------+
                                  |
                              Mongoose
                                  |
+---------------------------------v---------------------------------+
|                       MongoDB (Atlas / Local)                     |
|  Collections: users | tracks | rooms | roomhistory | messages(TTL)|
+---------------------------------+---------------------------------+
                                  |
                    Cloudinary / S3 / Signed Stream
```

---

## 2. MongoDB Database Design (5 Collections)

### 2.1 `users`
- `_id`: ObjectId
- `name`: String (required, trimmed, 2–60 chars)
- `email`: String (required, unique, lowercase)
- `passwordHash`: String (bcrypt, cost 10)
- `role`: Enum `['USER', 'ADMIN']` (default `'USER'`)
- `avatarUrl`: String (optional)
- `stats`: `{ minutesListened: Number, tracksPlayed: Number, trackCounts: Map<String, Number> }`
- `isBanned`: Boolean (default `false`)
- `createdAt`, `updatedAt`: Date

### 2.2 `tracks`
- `_id`: ObjectId
- `title`: String (required, indexed)
- `artist`: String (required, indexed)
- `album`: String
- `genre`: String (required, indexed)
- `moods`: `[String]` (indexed)
- `durationMs`: Number (required, > 0)
- `audioUrl`: String (required)
- `coverUrl`: String (required)
- `source`: Enum `['JAMENDO', 'FMA', 'PIXABAY', 'OWN']` (required)
- `licence`: String (required — tracks without a stored licence cannot be played)
- `attribution`: String (required)
- `uploadedBy`: ObjectId ref `User`
- `isActive`: Boolean (default `true`)
- `roomId`: ObjectId ref `Room` (null for global library; set for host private room uploads)
- `createdAt`, `updatedAt`: Date

### 2.3 `rooms`
- `_id`: ObjectId
- `code`: String (unique, uppercase 6-char alphanumeric, indexed)
- `name`: String (required, 2–80 chars)
- `coverUrl`: String
- `hostId`: ObjectId ref `User` (required)
- `visibility`: Enum `['PUBLIC', 'PRIVATE']` (default `'PUBLIC'`)
- `settings`:
  - `whoCanAdd`: Enum `['ALL', 'DJ_ONLY', 'HOST_ONLY']` (default `'ALL'`)
  - `skipThresholdPct`: Number (10–100, default `60`)
- `members`: `[{ userId: ObjectId ref User, role: 'HOST'|'DJ'|'LISTENER', joinedAt: Date, isOnline: Boolean, isMuted: Boolean }]`
- `bans`: `[ObjectId ref User]`
- `playback`:
  - `trackId`: ObjectId ref `Track` (nullable)
  - `addedBy`: ObjectId ref `User` (nullable)
  - `isPlaying`: Boolean (default `false`)
  - `positionMs`: Number (default `0`)
  - `updatedAtServer`: Number (epoch ms)
  - `version`: Number (default `1`, incremented on every playback change)
- `queue`: `[{ _id: ObjectId, trackId: ObjectId ref Track, addedBy: ObjectId ref User, votes: [ObjectId], addedAt: Date }]`
- `queueVersion`: Number (default `1`, incremented on every queue change)
- `skipVotes`: `[ObjectId ref User]`
- `status`: Enum `['ACTIVE', 'CLOSED']` (default `'ACTIVE'`)
- `emptySince`: Date (nullable; triggers 10-minute auto-close)
- `createdAt`, `updatedAt`: Date

### 2.4 `roomhistory`
- `_id`: ObjectId
- `roomId`: ObjectId ref `Room` (indexed)
- `trackId`: ObjectId ref `Track`
- `addedBy`: ObjectId ref `User`
- `startedAt`: Date (default `Date.now`)
- `skipped`: Boolean (default `false`)

### 2.5 `messages`
- `_id`: ObjectId
- `roomId`: ObjectId ref `Room` (indexed)
- `userId`: ObjectId ref `User`
- `text`: String (escaped, profanity-filtered, max 500 chars)
- `at`: Date (default `Date.now`, **TTL index `expireAfterSeconds: 604800` (7 days)**)

---

## 3. Synchronization Algorithm & Formulas

1. **Clock Offset (`client/src/sync/clock.js`)**:
   - Perform 6 `time:ping` `{ t0 }` -> `time:pong` `{ t0, serverNow }` exchanges (spaced 80 ms apart).
   - For each sample at receipt time `t3 = Date.now()`:
     - `rtt = t3 - t0`
     - `offset = serverNow - (t0 + rtt / 2)`
   - Sort by `rtt` ascending, take the **3 lowest-RTT samples**, pick the **median** `offset`.
   - `serverNowEst() = Date.now() + offset`.
   - Resynchronize every **30 seconds** and immediately on `document.visibilitychange` (`visible`).
2. **Expected Playback Position**:
   - If `isPlaying === true`: `expected = positionMs + (serverNowEst() - updatedAtServer)`
   - If `isPlaying === false`: `expected = positionMs`
   - First-start audio latency compensation (`player.js`): measure `audio.play()` -> actual `currentTime` advancement gap once and add it to the initial seek target.
3. **Drift Correction Loop (`client/src/sync/driftLoop.js`, every 1000 ms)**:
   - `drift = audio.currentTime * 1000 - expected`
   - `|drift| > 500 ms`: hard seek `audio.currentTime = expected / 1000`, `audio.playbackRate = 1.0`.
   - `60 ms < |drift| <= 500 ms`: soft rate nudge: `audio.playbackRate = drift > 0 ? 0.97 : 1.03`.
   - `|drift| <= 60 ms`: `audio.playbackRate = 1.0`.
   - Drift meter thresholds: Green `< 100 ms`, Amber `100..299 ms`, Red `>= 300 ms`.
4. **Server-Authoritative Track-End Timer**:
   - Scheduled on server for `remainingMs = Math.max(0, durationMs - positionMs)` whenever playing starts/resumes/seeks/advances.
   - Cancelled on pause, skip, room close, or empty playback.
   - Guarded by `playback.version` to prevent duplicate auto-advance.

---

## 4. Role & Permission Matrix (Backend-Enforced)

| Action | Host | DJ | Listener | Admin |
|---|---|---|---|---|
| Play / Pause / Seek / Skip | Yes | Yes | No | No |
| Add to queue | Yes | Yes | If `whoCanAdd === 'ALL'` | No |
| Vote on queue / Vote-to-skip | Yes | Yes | Yes | No |
| Reorder / Remove any queue item | Yes | Yes | Own items only | No |
| Grant/Revoke DJ, Kick/Ban, Room settings, Transfer/End room | Yes | No | No | No |
| Upload to room private library | Yes | No | No | No |
| Chat & Reactions | Yes (unless muted) | Yes (unless muted) | Yes (unless muted) | No |
| Upload global tracks, Manage licences/users/rooms/stats | No | No | No | Yes |

Host transfer rule on Host departure: longest-present `DJ`, else longest-present `LISTENER`; if empty, close room after 10 minutes.

---

## 5. REST API (`/api/v1`) & Socket.io Contract

### REST Conventions
- Success: `{ success: true, data, message? }`
- Error: `{ success: false, error: { code, message, details? } }`
- Pagination: `?page=1&limit=20&sort=-createdAt&search=` -> `{ items, page, limit, total, totalPages }`

### Core Endpoints
- `POST /auth/register`, `POST /auth/login`, `POST /auth/logout`, `GET /auth/me`, `POST /auth/guest` (P1 guest token)
- `POST /rooms`, `GET /rooms/public`, `GET /rooms/recent`, `GET /rooms/:code`, `POST /rooms/:code/join`, `POST /rooms/:code/leave`, `PATCH /rooms/:code/settings`, `POST /rooms/:code/transfer-host`, `DELETE /rooms/:code`
- `PATCH /rooms/:code/members/:userId/role`, `POST /rooms/:code/members/:userId/kick`, `POST /rooms/:code/members/:userId/ban`, `PATCH /rooms/:code/members/:userId/mute`
- `GET /rooms/:code/history`, `GET /rooms/:code/messages`, `GET /rooms/:code/vibe-suggestions` (P2)
- `GET /tracks?search=&genre=&mood=`, `GET /tracks/:id/stream` (HMAC-signed token or Bearer auth + HTTP `Range`), `GET /tracks/:id/stream-token`, `POST /rooms/:code/tracks` (Host private upload)
- `GET /users/me/stats`
- `POST /admin/tracks`, `PATCH /admin/tracks/:id`, `DELETE /admin/tracks/:id`, `GET /admin/rooms`, `DELETE /admin/rooms/:code`, `GET /admin/users`, `PATCH /admin/users/:id/ban`, `GET /admin/stats`

### Socket.io Events
- `time:ping` `{ t0 }` -> `time:pong` `{ t0, serverNow }`
- `room:join` `{ code }` -> `room:snapshot` `{ room, members, queue, queueVersion, playback, skipProgress, serverNow }`
- `room:leave` `{ code }`
- `playback:command` `{ code, action: 'PLAY'|'PAUSE'|'SEEK'|'SKIP', positionMs?, trackId? }` -> `playback:state`
- `queue:add`, `queue:vote`, `queue:remove`, `queue:reorder` -> `queue:updated` `{ queue, queueVersion }`
- `skip:vote` `{ code }` -> `skip:progress` `{ votes, needed, voters }`
- `chat:message` `{ code, text }`, `chat:typing` `{ code, isTyping }`, `reaction` `{ code, emoji }`
- `client:drift` `{ code, driftMs }` -> `room:diagnostics` (host-visible member drifts)
- `room:members_updated`, `room:kicked`, `room:closed`, `room:settings_updated`

---

## 6. Requirements Checklist

| ID | Priority | Feature | Status |
|---|---|---|---|
| AUTH-1 | P0 | Signup/login/logout, bcrypt, JWT, Socket handshake auth | Implemented & Tested |
| AUTH-2 | P1 | Guest join with display name via invite link | Implemented |
| ROOM-1 | P0 | Create/join/leave room, invite link/code, presence, host transfer, 10m close, kick/ban | Implemented & Tested |
| LIB-1 | P0 | Licensed music library (45 FMA tracks, 5 genres, MUSIC.md), search/filter, 10s preview, attribution | Implemented & Tested |
| LIB-2 | P1 | Admin upload (Multer + music-metadata + Cloudinary/S3) + Host room upload + signed/Range stream | Implemented & Tested |
| SYNC-1 | P0 | Server-authoritative playback state, versioned full-state broadcast | Implemented & Tested |
| SYNC-2 | P0 | Client clock offset (6 samples, 3 lowest RTT median, 30s & visibilitychange resync) | Implemented & Tested |
| SYNC-3 | P0 | Drift correction loop (1s: >500ms seek, >60ms 0.97/1.03 rate, else 1.0) | Implemented & Tested |
| SYNC-4 | P0 | Late join position + autoplay gesture gate ("Tap to start listening") + start latency | Implemented |
| SYNC-5 | P0 | On-screen drift meter (Green/Amber/Red) + host diagnostics | Implemented |
| Q-1 | P0 | Shared queue: add, toggle vote, deterministic order, remove own/any, DJ drag-drop reorder | Implemented & Tested |
| Q-2 | P0 | Vote-to-skip (ceil threshold) + server track-end timer auto-advance + idle state | Implemented & Tested |
| Q-3 | P1 | Preload next track 15s before current track ends | Implemented |
| ROLE-1 | P0 | Host, DJ, Listener, Admin roles strictly enforced on server | Implemented & Tested |
| SOC-1 | P1 | Chat (escaped, profanity filter, rate limit, host mute, 7d TTL), floating reactions (~2s), typing | Implemented & Tested |
| HIST-1 | P1 | `roomhistory` collection & panel + `/me` user listening stats & top tracks | Implemented & Tested |
| DISC-1 | P1 | Public rooms directory on `/` + recent rooms | Implemented & Tested |
| VIS-1 | P2 | Web Audio API `AnalyserNode` audio visualizer | Implemented |
| AI-1 | P2 | Vibe-based track suggestions from existing licensed library | Implemented |
