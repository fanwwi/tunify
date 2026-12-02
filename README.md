# TUNIFY — FEEL THE FREQUENCY.

**TUNIFY** is a futuristic, Neon Violet full-stack global music streaming platform built with **Next.js 16 (App Router)**, **NestJS**, **PostgreSQL + Prisma ORM**, **Redis**, **Socket.IO**, and **HTTP Range-request streaming**.

- **Visual Identity:** Deep Obsidian (`#090710`), Midnight Violet (`#171020`), Primary Accent (`#7C3AED`), Neon Accent (`#A855F7`), Lavender Highlight (`#D8B4FE`), **Geist Sans** + **Inter**.
- **Catalog & Experience:** 980 published tracks across 212 global artists (including 283 verified full-length tracks from Audius & Internet Archive plus global preview discovery across Pop, Hip-Hop, K-Pop, Russian, Kyrgyz, Uzbek, Turkish, Arabic, and Latin), synchronized LRC lyrics, official YouTube music videos with multi-language WebVTT subtitles, persistent background playback with Media Session API & PWA installability, hybrid recommendations, social listening rooms, Artist Studio, and Admin Dashboard.

---

## Architecture Overview

```text
sonora/
├── apps/
│   ├── api/                    # NestJS REST API + Socket.IO Gateways
│   │   ├── prisma/
│   │   │   ├── schema.prisma   # 29 normalized PostgreSQL tables + indexes
│   │   │   ├── migrations/     # Versioned Prisma SQL migrations
│   │   │   └── seed.ts         # Automated live catalog ingestion & seeding
│   │   ├── scripts/
│   │   │   ├── start-local-postgres.ts  # Local PostgreSQL daemon (no Docker required)
│   │   │   └── verify-e2e.ts            # End-to-end automated API verification
│   │   └── src/
│   │       ├── cache/          # Redis (ioredis) with automatic in-memory fallback
│   │       ├── storage/        # S3 + Local disk + HTTP Range (206) streaming
│   │       └── modules/
│   │           ├── auth/           # JWT + Refresh Rotation + Reuse Detection + Google OAuth
│   │           ├── users/          # Profiles, Avatars, Preferences, Follows, Reports
│   │           ├── catalog/        # Home, Explore, Tracks, Artists, Albums, Genres
│   │           ├── search/         # PostgreSQL Full-Text Search (to_tsvector/ts_rank)
│   │           ├── playlists/      # Playlist CRUD, Reordering, Share URLs + Socket.IO
│   │           ├── library/        # Liked songs, Followed Artists & Playlists
│   │           ├── playback/       # Telemetry events, Listening History, State Persistence
│   │           ├── recommendations/# Modular Hybrid Recommendation Engine (hybrid_v1)
│   │           ├── analytics/      # Personal Listening Statistics & Taste DNA
│   │           ├── rooms/          # Social Listening Rooms + Server-Authoritative Sync
│   │           ├── artist-studio/  # Artist Onboarding, Audio/Cover Upload, Releases
│   │           ├── ingestion/      # Internet Archive, Jamendo v3, MusicBrainz/CAA
│   │           ├── admin/          # Strict RBAC Moderation, Approvals, Audit Logs
│   │           └── audit/          # Immutable Security & Admin Audit Trail
│   └── web/                    # Next.js 16 App Router Frontend (Tailwind v4, Framer Motion)
│       └── src/
│           ├── app/            # 15+ full pages (Landing, Home, Explore, Search, Studio, Admin, Rooms...)
│           ├── components/     # Persistent AudioEngine, PlayerBar, QueueDrawer, AppShell
│           ├── store/          # Zustand persisted Auth & Global Player state
│           └── lib/            # Typed API client with auto-refresh token rotation
├── docker-compose.yml          # PostgreSQL 16, Redis 7, MinIO (S3), API, Web
└── .env.example                # Complete environment configuration reference
```

---

## Core Features

- **Global Music Catalog (677 Tracks, 100 Artists, 408 Albums, 16 Genres, 16 Playlists)**:
  - **215 Full-Length Streams**: Creative Commons & Public Domain tracks ingested from Internet Archive + SONORA Studio WAV asset (HTTP Range `206` streaming).
  - **462 Commercial Catalog Entries & Authorized 30s Previews**: Verified metadata, official 600×600 artwork, discographies (Albums, EPs, Singles), and authorized 30-second previews from the Apple iTunes Catalog API for 30 priority international artists (Drake, Chase Atlantic, The Neighbourhood, The Weeknd, Travis Scott, Kendrick Lamar, Frank Ocean, Arctic Monkeys, Lana Del Rey, Billie Eilish, Tyler The Creator, Kanye West, SZA, Post Malone, Playboi Carti, Don Toliver, Frank Sinatra, Rihanna, Taylor Swift, Olivia Rodrigo, Radiohead, Cigarettes After Sex, Joji, Daniel Caesar, Metro Boomin, Future, A$AP Rocky, 21 Savage, XXXTentacion, Mac Miller), plus optional Spotify Web API metadata enrichment.
  - Every track explicitly distinguishes `FULL_STREAM`, `PREVIEW_ONLY`, and `METADATA_ONLY` with license, attribution, and external provider links.
- **Persistent Singleton Background Audio Engine & PWA**:
  - Uses a single global `HTMLAudioElement` (`window.__SONORA_GLOBAL_AUDIO__`) that is never recreated across Next.js route changes, preventing duplicate audio instances or audio drops during navigation.
  - Full **Media Session API** (`metadata` with multi-size artwork, `playbackState`, `setPositionState`, `play`/`pause`/`previoustrack`/`nexttrack`/`seekbackward`/`seekforward`/`seekto`/`stop`) for lock-screen and Bluetooth controls.
  - Installable **PWA** (`manifest.webmanifest`, PNG icons, standalone display mode, Service Worker caching static app-shell assets while explicitly bypassing audio streams and auth endpoints).
- **Mobile-First Responsive Experience**:
  - Safe-area bottom navigation bar (Home, Search, Library, Profile), floating compact mini-player, swipe-to-dismiss expandable full-screen Now Playing sheet, horizontal snap-scroll shelves on Home/Explore/Artist pages, and mobile search/filter/sort/grid-list switching in Library.
- **HTTP-Only Cookie Authentication & Account Management**:
  - Zero sensitive tokens stored in `localStorage`. Access & rotating refresh tokens are stored in `HttpOnly` cookies with refresh-token-family reuse detection.
  - Supports registration (confirm password + strength validation + duplicate checks), email **or** username login, "Remember me" (30-day session), email verification, password reset, change password, active session management/revocation, account deletion, and optional Google OAuth.
- **PostgreSQL Full-Text Search**: Searches songs, artists, albums, playlists, and genres with `to_tsvector`/`plainto_tsquery` + `ts_rank`, autocomplete suggestions, debounced queries, genre & sort filters, pagination, personal search history, and trending searches.
- **Playlists & Real-Time Collaboration**: Create, edit, delete, upload custom cover, reorder tracks, toggle public/private/collaborative, follow public playlists, share via public `shareCode` URLs, and sync collaborative edits live over Socket.IO (`/playlists`).
- **Hybrid Recommendation Engine (`hybrid_v1`)**: Computes personalized recommendations from listening history (recency-decayed & completion-weighted), liked tracks, followed artists, favorite genres, audio-feature similarity (BPM, energy, valence, acousticness), popularity, and novelty. Powers *Made For You*, *Discover Weekly*, *Daily Mixes*, *Similar Tracks*, and *Recommended Artists*.
- **Listening Analytics**: Real PostgreSQL aggregations for total listening time, top artists, most played tracks, favorite genres, 14-day activity area chart, monthly listening minutes bar chart, and personal sonic taste profile.
- **Social Listening Rooms**: Create rooms, share invite codes, join live sessions, see online participants, chat, share queues, and stay synchronized via server-authoritative clock computation over Socket.IO (`/rooms`).
- **Artist Studio**: Create artist profiles, upload cover art and authorized audio files, create albums, view real play/listener metrics, and submit releases to the Admin approval queue before public publishing.
- **Admin Dashboard**: Strictly guarded by `@Roles(Role.ADMIN)` — platform analytics, user role/status control, artist verification, track/album/playlist/genre management, artist release approvals, audio sources & live ingestion job triggers, moderation reports, and audit logs.

---

## Demo Accounts (Created by Seed Script)

| Role   | Email               | Password          |
| ------ | ------------------- | ----------------- |
| Admin  | `admin@sonora.app`  | `AdminSonora123!` |
| Artist | `artist@sonora.app` | `ArtistSonora123!`|
| User   | `demo@sonora.app`   | `DemoSonora123!`  |

---

## Setup & Running Locally

### Prerequisites
- Node.js `>= 20`
- Docker & Docker Compose *(optional — local embedded PostgreSQL fallback is included)*

### Option A — Full Docker Compose Stack (Recommended for Production / Staging)
```bash
cp .env.example .env
docker compose up -d --build
# Run database seed inside api container
docker compose exec api npm run prisma:seed
```
Services:
- Frontend: `http://localhost:3000`
- Backend API: `http://localhost:4000/api`
- Swagger OpenAPI Docs: `http://localhost:4000/api/docs`
- MinIO S3 Console: `http://localhost:9001`

### Option B — Local Development (No Docker Required)
1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env`, `apps/api/.env`, and `apps/web/.env.local`.
3. Start PostgreSQL (either your own instance or the bundled local PostgreSQL daemon):
   ```bash
   npm run pg:local --workspace=apps/api
   ```
4. Run migrations and generate Prisma Client:
   ```bash
   npm run db:generate
   npx --workspace=apps/api prisma migrate deploy
   ```
5. Seed the database and ingest 200+ real licensed tracks:
   ```bash
   npm run db:seed
   ```
6. Run both API & Web servers:
   ```bash
   npm run dev
   ```

---

## API Reference (Highlights)

Interactive Swagger documentation is served live at **`http://localhost:4000/api/docs`**.

| Group | Key Endpoints |
| ----- | ------------- |
| **Health** | `GET /api/health` |
| **Auth** | `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/refresh`, `POST /api/auth/logout`, `GET /api/auth/me`, `POST /api/auth/forgot-password`, `POST /api/auth/reset-password`, `GET /api/auth/google` |
| **Catalog** | `GET /api/catalog/landing`, `GET /api/catalog/home`, `GET /api/catalog/explore`, `GET /api/catalog/tracks`, `GET /api/catalog/artists/:id`, `POST /api/catalog/artists/:id/follow`, `GET /api/catalog/albums/:id`, `GET /api/catalog/genres` |
| **Search** | `GET /api/search`, `GET /api/search/suggestions`, `GET /api/search/trending`, `GET/DELETE /api/search/history` |
| **Playlists** | `GET/POST /api/playlists`, `GET/PATCH/DELETE /api/playlists/:id`, `POST /api/playlists/:id/cover`, `POST/DELETE /api/playlists/:id/tracks`, `PUT /api/playlists/:id/reorder`, `POST /api/playlists/:id/follow` |
| **Library** | `GET /api/library`, `GET /api/library/liked`, `POST /api/library/liked/:trackId` |
| **Playback & Analytics** | `POST /api/playback/event`, `PUT /api/playback/state`, `GET /api/playback/recent`, `GET /api/analytics/me` |
| **Recommendations** | `GET /api/recommendations/for-you`, `GET /api/recommendations/discover-weekly`, `GET /api/recommendations/daily-mixes`, `GET /api/recommendations/similar/:trackId`, `POST /api/recommendations/feedback/:trackId` |
| **Listening Rooms** | `GET/POST /api/rooms`, `GET /api/rooms/:code`, `POST /api/rooms/:code/join`, `POST /api/rooms/:code/playback`, `POST /api/rooms/:code/queue`, Socket.IO namespace `/rooms` |
| **Artist Studio** | `GET /api/artist-studio/dashboard`, `POST /api/artist-studio/profile`, `POST /api/artist-studio/albums`, `POST /api/artist-studio/tracks`, `DELETE /api/artist-studio/tracks/:id` |
| **Storage & Streaming** | `POST /api/storage/upload`, `GET /api/storage/stream/:folder/:filename` (HTTP Range 206), `GET /api/storage/file/:folder/:filename` |
| **Admin (RBAC)** | `GET /api/admin/analytics`, `GET/PATCH /api/admin/users`, `GET/PATCH /api/admin/artists`, `GET/PATCH/DELETE /api/admin/tracks`, `POST/DELETE /api/admin/genres`, `GET/POST /api/admin/releases`, `GET/POST /api/admin/ingestion`, `GET/PATCH /api/admin/reports`, `GET /api/admin/audit-logs` |

---

## Verification & Testing

With PostgreSQL and the API running:
```bash
npm run build:api
npm run build:web
npx --workspace=apps/api tsx scripts/verify-e2e.ts
```

---

## Full-Length Music Providers & Commercial Licensing Matrix

SONORA strictly separates **`FULL_TRACK`** (complete beginning-to-end authorized recordings) from **`PREVIEW_ONLY`** (commercial 30-second previews), **`VIDEO_ONLY`** (official YouTube embedded player), and **`METADATA_ONLY`** entries.

| Provider | Full-Length Playback? | Countries | Commercial Major-Label Artists? | Licensing & Estimated Pricing | API & Integration Status |
| -------- | --------------------- | --------- | ------------------------------- | ----------------------------- | ------------------------ |
| **Audius Open Streaming Network** | **Yes (`FULL_TRACK`)** | Worldwide | Independent & select major electronic/hip-hop artists who directly upload to Audius | Free public API; artist-authorized direct streaming | **Integrated live** (`AudiusProvider`, `GET /v1/tracks/:id/stream?app_name=SONORA`) |
| **Internet Archive (Curated CC & Public Domain)** | **Yes (`FULL_TRACK`)** | Worldwide | Public-domain classical/jazz & CC-licensed independent artists | Free; requires license & attribution compliance | **Integrated live** (`InternetArchiveProvider`, audited & cleaned) |
| **Jamendo API v3.0** | **Yes (`FULL_TRACK`)** | Worldwide | Independent CC artists (no UMG/Sony/Warner major labels) | Free non-commercial tier; commercial licensing tiers available | **Integrated** (`JamendoProvider`; activates when `JAMENDO_CLIENT_ID` is set) |
| **Apple iTunes Catalog API** | No — **30s Official Previews (`PREVIEW_ONLY`)** + Metadata | 170+ countries | **Yes** (Drake, The Weeknd, Chase Atlantic, BTS, Bad Bunny, regional catalogs) | Free public catalog/preview API; full playback requires Apple MusicKit JS + user Apple Music subscription ($99/yr Apple Developer Program) | **Integrated live** (`ITunesCatalogProvider`) |
| **YouTube Official IFrame Embed** | Official Music Videos (`VIDEO_ONLY` / Video Mode) | Worldwide (subject to uploader region rules) | **Yes** (official label channels where embedding is permitted) | Free via YouTube Terms of Service; audio extraction/downloading strictly prohibited | **Integrated live** (`VideoPlayerView` via `youtube-nocookie.com/embed`) |
| **Spotify Web API + Web Playback SDK** | Metadata only via REST; full playback **only** for logged-in Spotify Premium users in browser | 180+ countries | **Yes** | Free developer tier (quota-limited); Extended Quota Mode requires Spotify app review; cannot redistribute or stream to non-Premium users | **Metadata adapter integrated** (`SpotifyMetadataProvider`; activates with `SPOTIFY_CLIENT_ID` / `SPOTIFY_CLIENT_SECRET`) |
| **7digital / Napster / Direct Major-Label Licensing (UMG, Sony, Warner + PROs + MLC)** | **Yes (Full Commercial Catalog)** | Territory-specific per contract | **Yes** | Commercial B2B licensing required: typically **$25,000–$250,000+/year minimum guarantees**, ~$0.003–$0.008 per stream royalties, plus PRO/mechanical reporting (ASCAP/BMI/SESAC/MLC/PRS/GEMA) | Architecture ready via pluggable `MusicProviderAdapter` & `PlaybackAvailability` |

---

## Background Playback & Mobile Browser Limitations

SONORA implements the strongest web-standard background playback stack possible (persistent singleton `HTMLAudioElement`, Media Session API with `setPositionState` + all transport handlers, lifecycle visibility sync, and PWA standalone mode), subject to standard OS/browser constraints:
- **Android Chrome / Edge / Installed PWA**: Supports background playback, screen-off playback, lock-screen artwork & controls, and Bluetooth headphone play/pause/skip reliably.
- **iOS Safari & iOS Home-Screen PWA**: Supports background playback and lock-screen / AirPods controls while an active audio stream is playing, but iOS requires an explicit user tap to start initial playback and may suspend background JavaScript timers or automatic track-to-track transitions if the OS aggressively reclaims memory in standalone PWA mode.
- **Desktop Browsers (Chrome, Edge, Safari, Firefox)**: Full background playback, system media controls (Windows SMTC / macOS Now Playing), and hardware media keys.
- **Audio Caching**: The Service Worker intentionally never caches audio streams or `/api/storage/stream/` Range requests to comply with copyright/licensing terms and avoid stale or oversized media caches.

---

## Environment Variables

See [`.env.example`](.env.example) for the complete list, including optional credentials:
- `JAMENDO_CLIENT_ID` — enables live Jamendo API v3.0 catalog ingestion (free developer key at https://developer.jamendo.com).
- `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` — enables Google OAuth login.
- `STORAGE_DRIVER=s3` + `S3_*` — switches media uploads from local disk fallback to S3 / MinIO.
- `REDIS_URL` — enables Redis distributed caching (automatically falls back to in-memory TTL cache if Redis is offline).
