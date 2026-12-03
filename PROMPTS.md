# PROMPTS.md — Key Engineering Prompts Log

> Running log of the most important prompts used to architect, implement, test, and document PulseJam (PS06).

1. **Initial Audit & Architecture Plan** — Audited the 17-page PS06 PDF and workspace, produced `SPEC.md`, DB schemas, API/Socket contract, and P0/P1/P2 roadmap.
2. **Project Scaffold & Config** — Created separate `client/` (Vite + React + Tailwind) and `server/` (Express + Socket.io + Mongoose) skeletons with ESLint/Prettier and `server/.env.example`.
3. **Database Models & Seed Library** — Designed `User`, `Track`, `Room`, `RoomHistory`, and `Message` (7-day TTL) schemas plus seeded 40+ licensed tracks across 5 genres with `MUSIC.md`.
4. **Auth, Security & RBAC Middleware** — Implemented bcrypt + JWT auth, Zod validation, Helmet, CORS, rate limiters, and server-side Host/DJ/Listener/Admin permission guards.
5. **Clock Synchronization Engine (`clock.js`)** — Built 6-sample `time:ping`/`time:pong` offset estimation (median of 3 lowest RTTs) with 30s periodic and `visibilitychange` resync.
6. **Server-Authoritative Playback & Auto-Advance** — Built `playback.service.js` with monotonic `version`, `durationMs - positionMs` track-end timers, and full `playback:state` broadcasts.
7. **Drift Correction & Audio Player (`driftLoop.js`, `player.js`)** — Implemented 1s drift loop (`>500ms` seek, `>60ms` `0.97`/`1.03` rate nudge), latency compensation, and mobile autoplay gesture overlay.
8. **Shared Queue & Vote-to-Skip** — Implemented deterministic queue ordering (`votes desc`, `addedAt asc`), toggle votes, `dnd-kit` DJ reorder, and configurable `ceil(activeMembers * pct / 100)` skip voting.
9. **Social, History, Preload & Bonus Features** — Added sanitized/profanity-filtered chat, 2s floating reactions, room history, `/me` listening stats, 15s next-track preload, `AnalyserNode` visualizer, and vibe suggestions.
10. **Testing, Verification & Documentation** — Ran automated unit/integration tests for auth, RBAC, sync math, queue determinism, and builds; finalized `README.md` and Postman/Socket docs.
11. **Finishing, Port Resolution, Atlas Verification & Hardening** — Resolved port 5000 macOS Control Center conflict (migrated consistently to port 5001), seeded MongoDB Atlas (`spotifyJam`), hardened room locks/socket eviction/XSS-safe chat rendering/buffering recovery/preload URL caching, expanded unit + integration + socket tests, and verified live E2E flows.
