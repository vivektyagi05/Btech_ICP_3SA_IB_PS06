# PulseJam — Collaborative Listening Rooms in Sync

<p align="center">
  <strong>Listen together. Stay in sync. Make the room yours.</strong>
</p>

<p align="center">
  A full-stack collaborative music listening platform built for <strong>Problem Statement 06: Spotify Jam — Listen Together in Sync</strong>.
</p>

<p align="center">
  <img alt="React" src="https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black">
  <img alt="Vite" src="https://img.shields.io/badge/Vite-6-646CFF?logo=vite&logoColor=white">
  <img alt="Node.js" src="https://img.shields.io/badge/Node.js-20%2B-339933?logo=node.js&logoColor=white">
  <img alt="Express" src="https://img.shields.io/badge/Express-4-000000?logo=express&logoColor=white">
  <img alt="Socket.io" src="https://img.shields.io/badge/Socket.io-4-010101?logo=socket.io&logoColor=white">
  <img alt="MongoDB" src="https://img.shields.io/badge/MongoDB-Atlas-47A248?logo=mongodb&logoColor=white">
</p>

---

## Overview

PulseJam turns music listening into a shared, real-time room experience. A host creates a public or private room, invites friends with a six-character room code or link, and everyone listens to a common queue. Members can suggest tracks, vote, chat, react, and participate according to their room role.

The platform is designed around **server-authoritative playback state**. Clients estimate the server clock offset and continuously correct playback drift so that listeners converge on the same playback position.

> **Project scope:** PulseJam uses a catalog of Creative Commons tracks and license-aware streaming. Refer to [`MUSIC.md`](./MUSIC.md) for track sources and license details, and [`SPEC.md`](./SPEC.md) for schemas, formulas, and REST/Socket.io contracts.

## Contents

- [Highlights](#highlights)
- [How PulseJam Works](#how-pulsejam-works)
- [Architecture](#architecture)
- [Synchronized Playback](#synchronized-playback)
- [Rooms, Roles, and Queue](#rooms-roles-and-queue)
- [Music Catalog and Streaming](#music-catalog-and-streaming)
- [Social and Bonus Features](#social-and-bonus-features)
- [Technology Stack](#technology-stack)
- [Getting Started](#getting-started)
- [Environment Configuration](#environment-configuration)
- [Run the Application](#run-the-application)
- [Seed Data and Demo Accounts](#seed-data-and-demo-accounts)
- [Testing, Linting, and Build](#testing-linting-and-build)
- [API Overview](#api-overview)
- [Deployment](#deployment)
- [Known Limitations and Verification Notes](#known-limitations-and-verification-notes)
- [Project Documentation](#project-documentation)

## Highlights

### Listening together in sync
- Server-authoritative playback state with monotonically increasing version numbers.
- Room-level operation serialization using `withRoomLock`.
- NTP-style clock offset estimation using six ping/pong samples and the median of the three lowest-RTT samples.
- Periodic clock resynchronization every 30 seconds and on browser `visibilitychange`.
- A one-second drift correction loop:
  - `|drift| > 500 ms`: hard seek.
  - `60 ms < |drift| <= 500 ms`: soft correction using `playbackRate` (`0.97×` or `1.03×`).
  - `|drift| <= 60 ms`: normal playback at `1.0×`.
- Late-join synchronization, buffering recovery, browser autoplay handling, and server-authoritative track-end auto-advance.
- Live drift meter and Host-side listener diagnostics.

### Shared rooms and queue
- Public and private listening rooms.
- Six-character room codes and invite links.
- Host, DJ, Listener, and Admin roles with backend-enforced permissions.
- Track suggestions, toggleable upvotes, deterministic queue sorting, and DJ drag-and-drop reordering.
- Configurable vote-to-skip threshold.
- Next-track preloading.

### Licensed music catalog
- 45 seeded Creative Commons Free Music Archive tracks across five genres.
- Search by title, artist, genre, and mood.
- License enforcement and expiring HMAC-signed stream URLs.
- HTTP `206 Partial Content` support for audio Range requests.
- Admin/Host uploads with metadata extraction.

### Social experience
- Real-time chat with escaping and profanity filtering.
- Typing indicators, chat mute, and floating emoji reactions.
- Room listening history and user listening statistics.
- Web Audio API visualizer and AI Vibe track suggestions.

### Account and room management
- Registration, login, logout, password hashing, and JWT authentication.
- Socket.io handshake authentication.
- Room-scoped guest access.
- Host transfer, kick, ban, and mute controls.
- Empty-room auto-close after the configured 10-minute interval.

## How PulseJam Works

The following describes the high-level flow. See [`SPEC.md`](./SPEC.md) for exact event names, payloads, schemas, and contract details.

```mermaid
flowchart TD
    A[User registers or joins as guest] --> B[Create or join a listening room]
    B --> C[Room membership and role are checked]
    C --> D[Client connects through Socket.io]
    D --> E[Client receives authoritative room and playback state]
    E --> F[Host or DJ manages playback and queue]
    F --> G[Server updates versioned playback state]
    G --> H[Room members receive real-time updates]
    H --> I[Clients estimate server time and correct playback drift]
    I --> J[Listeners hear the shared track in sync]
    B --> K[Members chat, vote, and react]
    K --> H
```

### Track queue lifecycle

```mermaid
flowchart LR
    A[Member suggests a licensed track] --> B[Track is added to room queue]
    B --> C[Members vote]
    C --> D[Queue sorted by votes and tie-breakers]
    D --> E[Host/DJ controls or vote-to-skip advances queue]
    E --> F[Next track is preloaded]
    F --> G[Server-authoritative playback begins]
    G --> H[Track end triggers server auto-advance]
```

## Architecture

PulseJam is organized as a React client and an Express/Socket.io server, with MongoDB accessed through Mongoose.

```mermaid
flowchart LR
    subgraph Client["client/ — React 19 + Vite"]
        UI[Pages and Components]
        STORE[Zustand Stores]
        CLOCK[sync/clock.js]
        DRIFT[sync/driftLoop.js]
        PLAYER[sync/player.js]
        UI --> STORE
        UI --> CLOCK
        UI --> DRIFT
        UI --> PLAYER
    end

    subgraph Server["server/ — Express + Socket.io"]
        REST[REST API]
        SOCKET[Socket.io Events]
        ROOM[services/room.manager.js]
        PLAYBACK[services/playback.service.js]
        QUEUE[services/queue.service.js]
        STREAM[services/stream.service.js]
        REST --> ROOM
        SOCKET --> ROOM
        ROOM --> PLAYBACK
        ROOM --> QUEUE
        REST --> STREAM
    end

    DB[(MongoDB Atlas<br/>spotifyJam)]
    Client <--> |REST /api/v1| REST
    Client <--> |Socket.io real-time events| SOCKET
    ROOM --> DB
    PLAYBACK --> DB
    QUEUE --> DB
    STREAM --> DB
```

### Main responsibilities

| Component | Responsibility |
|---|---|
| `client/` | User interface, room interactions, audio playback, client-side synchronization |
| `client/sync/clock.js` | Server clock offset estimation |
| `client/sync/driftLoop.js` | Periodic playback drift measurement and correction |
| `client/sync/player.js` | HTMLAudio playback, Web Audio analyser, and preloading |
| `client/store/` | Zustand authentication and room state |
| `server/` | REST API and Socket.io server |
| `server/services/room.manager.js` | Room membership, presence, and room coordination |
| `server/services/playback.service.js` | Playback state, versions, timers, and synchronization events |
| `server/services/queue.service.js` | Shared queue operations and deterministic sorting |
| `server/services/stream.service.js` | Signed stream URLs and audio Range handling |
| Mongoose / MongoDB | Persistence for users, tracks, rooms, room history, and messages |

> This diagram is a conceptual map of the components described in the project summary. For detailed schemas and event contracts, consult [`SPEC.md`](./SPEC.md).

## Synchronized Playback

PulseJam aims to keep listener playback aligned through clock estimation and drift correction.

### 1. Estimate server clock offset

The client performs six `time:ping` / `time:pong` samples. It uses the median offset from the three lowest round-trip-time samples to estimate the difference between client and server clocks.

Clock synchronization is repeated:
- Every 30 seconds.
- When the browser tab becomes visible again (`visibilitychange`).

### 2. Calculate playback drift

The client compares its local playback position against the position expected from the authoritative server playback state.

### 3. Correct drift

| Absolute drift | Client behavior |
|---:|---|
| `<= 60 ms` | Normal playback (`1.0×`) |
| `> 60 ms` and `<= 500 ms` | Soft correction (`0.97×` or `1.03×`) |
| `> 500 ms` | Hard seek to the expected position |

### 4. Handle real-world browser behavior
- Late joiners synchronize to the current room playback state.
- Buffering recovery triggers resynchronization.
- Browser autoplay restrictions are handled through a **“Tap to start listening”** gate.
- Track-end auto-advance is controlled by the server.
- The Live Drift Meter displays listener drift; Host diagnostics provide per-listener visibility.

**Synchronization target:** The project describes a sub-150 ms listening experience. Actual multi-device performance depends on browser behavior, audio buffering, network conditions, and the deployment environment; it must be measured on real devices.

## Rooms, Roles, and Queue

### Room access
- Public rooms can be discovered through the public room listing.
- Private rooms are accessed using an invite code or link.
- Room codes are six characters long.
- Guest access is scoped to a room.

### Role model

| Role | Typical responsibility |
|---|---|
| Host | Room owner; manages room settings, playback, members, and host transfer |
| DJ | Can perform DJ-authorized queue and playback actions |
| Listener | Joins the room, listens, chats, reacts, and participates in voting |
| Admin | Administrative management across platform resources |

Permissions are stated to be enforced on the backend. Refer to `SPEC.md` for the definitive permission matrix.

### Queue ordering and voting
- Members can add licensed tracks to the shared queue.
- Votes can be toggled; duplicate active votes are prevented.
- Queue ordering is deterministic: `votes desc`, `addedAt asc`, then `_id`.
- DJs can reorder tracks using `dnd-kit`.
- Vote-to-skip threshold is calculated as:

```text
ceil(activeMembers * pct / 100)
```

- The next track is preloaded 15 seconds before it is due to play.

## Music Catalog and Streaming

PulseJam includes a seeded catalog described as 45 Creative Commons Free Music Archive tracks across five genres:

- Lo-fi
- Electronic
- Ambient
- Indie Rock
- Jazz

Catalog discovery supports title, artist, genre, and mood search. The project describes mandatory license enforcement, expiring HMAC-signed stream URLs, and HTTP Range support for audio playback.

Hosts/Admins can upload audio, with metadata extraction performed using `music-metadata`.

**Track attribution and license information:** [`MUSIC.md`](./MUSIC.md)

> Make sure each track is used according to its specific license terms, including attribution or other conditions where applicable.

## Social and Bonus Features

- **Chat:** Real-time room messages with escaping and profanity filtering; MongoDB TTL retention is described as seven days.
- **Typing indicators:** Show when a room member is typing.
- **Chat moderation:** Host can mute chat for a member.
- **Floating reactions:** Emoji reactions appear live in the room.
- **Room history:** Logs played-track history.
- **Listening statistics:** `/me` statistics include listening activity.
- **Visualizer:** Web Audio API `AnalyserNode` visualization.
- **AI Vibe suggestions:** Recommends tracks based on a room’s vibe.

## Technology Stack

| Layer | Technologies |
|---|---|
| Frontend | React 19, Vite 6, Tailwind CSS v4, React Router 7 |
| State management | Zustand |
| Real-time client | Socket.io Client |
| UI / interactions | `@dnd-kit`, Framer Motion, `node-vibrant`, Lucide React |
| Backend | Node.js, Express 4, Socket.io 4 |
| Database / ODM | MongoDB Atlas, Mongoose 8 |
| Validation and security | Zod, bcrypt, jsonwebtoken, Helmet, `express-rate-limit`, CORS |
| Audio and uploads | `music-metadata`, Multer, Cloudinary |
| Testing | Node built-in test runner, Supertest, `mongodb-memory-server` |
| Linting | ESLint 9 |

## Getting Started

### Prerequisites

- Node.js `>= 20.x` (project notes report testing on Node v24)
- npm `>= 10.x`
- MongoDB Atlas cluster or local MongoDB instance
- Git

For Windows 10/11, follow [`WINDOWS_SETUP.md`](./WINDOWS_SETUP.md) for PowerShell-specific setup and launcher scripts.

### 1. Clone the repository

```bash
git clone <REPOSITORY_URL>
cd jam-app
```

Replace `<REPOSITORY_URL>` with the repository URL.

### 2. Install dependencies

```bash
npm install --prefix server
npm install --prefix client
```

Or, from the repository root, if the root script is available:

```bash
npm run install:all
```

### 3. Configure the backend environment

Copy the example environment file:

```bash
cp server/.env.example server/.env
```

On Windows PowerShell:

```powershell
Copy-Item server/.env.example server/.env
```

Set the required database URI and secrets in `server/.env`. See [Environment Configuration](#environment-configuration).

### 4. Seed the database

```bash
npm run seed --prefix server
```

The provided seed process is described as adding the 45-track catalog, five demo users, and demo room `PULSE1`.

### 5. Start the server and client

Open two terminals and follow [Run the Application](#run-the-application).

## Environment Configuration

Configure `server/.env` using `server/.env.example` as the source of truth.

| Variable | Purpose |
|---|---|
| `PORT` | Backend listening port; project setup uses `5001` |
| `MONGO_URI` | MongoDB connection URI, using the `spotifyJam` database |
| `JWT_SECRET` | Secret used for JWT signing |
| `STREAM_SECRET` | Secret used for signing expiring audio stream URLs |
| `CLIENT_URL` | Client origin, commonly `http://localhost:5173` |
| `CLOUDINARY_URL` | Optional Cloudinary configuration for persistent uploaded audio |
| `JAMENDO_CLIENT_ID` | Optional Jamendo integration credential |
| `STREAM_URL_TTL_SEC` | Optional signed stream URL lifetime; described default is `3600` |

Example shape (replace placeholders; do not commit real credentials):

```dotenv
PORT=5001
MONGO_URI=mongodb+srv://<username>:<password>@<cluster-url>/spotifyJam?retryWrites=true&w=majority
JWT_SECRET=<long-random-secret>
STREAM_SECRET=<another-long-random-secret>
CLIENT_URL=http://localhost:5173
STREAM_URL_TTL_SEC=3600
```

**Security:** Keep `.env` files and production secrets out of version control. Use unique, strong secrets for deployed environments.

## Run the Application

### Terminal 1 — Backend

```bash
npm run dev --prefix server
```

Backend URL: `http://localhost:5001`

Health endpoint:

```text
GET http://localhost:5001/api/v1/health
```

### Terminal 2 — Frontend

```bash
npm run dev --prefix client
```

Frontend URL: `http://localhost:5173`

The project configuration is described as proxying `/api` and `/socket.io` to `http://localhost:5001`.

## Seed Data and Demo Accounts

The seed script is described as providing the following demo accounts:

| Role | Email | Password |
|---|---|---|
| Admin | `admin@demo.com` | `Admin@123` |
| Host | `ishaan@demo.com` | `Demo@123` |
| DJ | `tanya@demo.com` | `Demo@123` |
| Listener | `dev@demo.com` | `Demo@123` |
| Listener | `riya@demo.com` | `Demo@123` |

**Demo public room:** `PULSE1` — *Midnight Lo-fi & Chill*

These are development/demo credentials. Do not use them in a public deployment; replace or disable seeded accounts and rotate credentials.

## Testing, Linting, and Build

Run the project checks:

```bash
npm test --prefix server
npm run lint --prefix server
npm test --prefix client
npm run lint --prefix client
npm run build --prefix client
```

These commands describe the available project scripts. Test results should be reported with the date, environment, and command used; this README does not imply that the checks have been run in the current environment.

## API Overview

PulseJam exposes REST endpoints under `/api/v1` and uses Socket.io for real-time room communication.

### REST endpoint groups

| Group | Example endpoint | Purpose |
|---|---|---|
| Health | `GET /api/v1/health` | Health status and server time |
| Authentication | `/api/v1/auth/*` | Register, login, logout, profile, guest token |
| Rooms | `/api/v1/rooms/*` | Create, discover, join, configure, and manage rooms |
| Members | `/api/v1/rooms/:code/members/*` | Role, kick, ban, mute operations |
| Playback / queue | Room-related REST and Socket.io contracts | Shared playback and queue operations |
| Tracks | `/api/v1/tracks/*` | Catalog search and signed streaming access |
| User statistics | `/api/v1/users/me/stats` | Listening statistics |
| Admin | `/api/v1/admin/*` | Platform administration |

For the full endpoint list, request/response shapes, event names, and permissions, see [`SPEC.md`](./SPEC.md).

### API resources

- Postman collection: [`pulsejam-postman.json`](./pulsejam-postman.json)
- REST and Socket.io contract: [`SPEC.md`](./SPEC.md)

## Deployment

The deployment approach described by the project separates the backend and frontend.

### Backend — Render, Railway, or Fly.io

- Root directory: `server`
- Install/build command: `npm install`
- Start command: `npm start`
- Configure `PORT`, `MONGO_URI`, `JWT_SECRET`, `STREAM_SECRET`, `CLIENT_URL`, and `NODE_ENV=production`.
- Configure `CLOUDINARY_URL` if uploaded audio must persist on an ephemeral host.
- Confirm the hosting provider supports WebSocket connections.

### Frontend — Vercel or Netlify

- Root directory: `client`
- Build command: `npm run build`
- Output directory: `dist`
- Configure:
  - `VITE_API_URL=https://<your-backend-domain>/api/v1`
  - `VITE_SOCKET_URL=https://<your-backend-domain>`
- Add an SPA rewrite so routes such as `/room/PULSE1` resolve to `index.html`.

### Deployment checklist

- [ ] Replace seeded demo credentials or disable demo accounts.
- [ ] Set strong, unique production secrets.
- [ ] Configure the production MongoDB URI and access controls.
- [ ] Set the correct client origin and CORS policy.
- [ ] Verify REST requests and Socket.io connections from the deployed client.
- [ ] Verify audio stream URLs, Range requests, and upload persistence.
- [ ] Verify room synchronization on multiple real devices and networks.
- [ ] Confirm track attribution and license conditions are met.
- [ ] Review logs and rate limits for the production environment.

## Known Limitations and Verification Notes

- External Creative Commons audio hosted on `archive.org` may restrict cross-origin frequency data for Web Audio `AnalyserNode`. The project describes a fallback visualization when frequency data is unavailable.
- Audio uploaded to local `server/uploads/` storage may not persist across restarts on ephemeral hosting. Cloudinary configuration is described as the persistence option.
- The stated sub-150 ms synchronization target requires measurement on the target network with real devices; browser scheduling, buffering, and network conditions affect results.
- The README feature descriptions are based on the supplied project summary. Validate them against the current source, `SPEC.md`, and `MUSIC.md` before treating them as release evidence.
- Track catalog licensing should be checked track-by-track against the referenced source and license terms.

## Project Documentation

| Document | Description |
|---|---|
| [`SPEC.md`](./SPEC.md) | Data schemas, synchronization formulas, REST API, and Socket.io contracts |
| [`MUSIC.md`](./MUSIC.md) | Track source URLs, Creative Commons license details, and attribution |
| [`WINDOWS_SETUP.md`](./WINDOWS_SETUP.md) | Windows setup, PowerShell commands, and launcher scripts |
| [`pulsejam-postman.json`](./pulsejam-postman.json) | Postman collection for API exploration |

---

<p align="center">
  <strong>PulseJam — One room. One queue. One shared beat.</strong>
</p>
