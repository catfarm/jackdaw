<div align="center">
  <img src="src/assets/images/jackdaw_stealing_bookmark_clean_1798393702697.jpg" alt="Jackdaw logo" width="160" />
  <h1>Jackdaw</h1>
  <p>
    <b>Self-hosted ebook library, reading sync, and RPG reading companion.</b><br/>
    Index your ebooks, browse them on your e-reader via OPDS, sync reading
    progress with KOReader / CrossPoint, and level up a 3D Reader Guild as you read.
  </p>
  <p>
    <a href="#screenshots">Screenshots</a> &middot;
    <a href="#quick-start">Quick Start</a> &middot;
    <a href="#connecting-your-e-reader">Connect a Device</a> &middot;
    <a href="#configuration">Configuration</a> &middot;
    <a href="#features">Features</a> &middot;
    <a href="#troubleshooting">Troubleshooting</a>
  </p>
</div>

---

## What is Jackdaw?

Jackdaw is a single-process Node.js server that gives you five things:

1. **Archival library** — upload or auto-index ebooks, extract metadata & covers, full-text search, duplicate detection, bulk editing.
2. **OPDS catalog** — browse and download your library on any e-reader (KOReader, Readium apps, etc.).
3. **Reading sync** — multi-user KOReader Kosync plus CrossPoint 2.0 / `crosssync.koplugin` HTTP sync for progress, stats, clippings, and bookmarks.
4. **Reading analytics** — time, pages, streaks, daily charts, and per-book session history.
5. **Reader Guild** — an interactive 3D RPG where synced reading sessions level up your scholar, familiar, study room, and collection.

All data lives in one SQLite database plus a `./data` folder — back that up and your whole library survives.

---

## Screenshots

### Library
![Jackdaw Library view](docs/screenshots/library.png)

### Reader Guild (3D RPG Companion)
![Jackdaw Reader Guild view](docs/screenshots/guild.png)

### Reading Stats
![Jackdaw Reading Statistics view](docs/screenshots/stats.png)

---

## Quick Start

### Option 1: Local (Node.js)

**Prerequisites:** Node.js **22+**. On platforms where `better-sqlite3` has no
prebuilt binary you also need `python3`, `make`, and `g++` to compile it.

```bash
npm install
cp .env.example .env      # optional — see Configuration below
npm run dev               # development server (API + Vite HMR)
```

Open **http://localhost:3000**.

For a production run:

```bash
npm run build             # bundles the client into dist/
npm start                 # starts the server in production mode
```

> **First launch:** Jackdaw seeds a handful of **sample books** so you can
> explore immediately. Start with an empty library by setting
> `JACKDAW_SEED_SAMPLE_DATA=false` before first run (or toggle it under
> **Settings → Library & Imports** afterwards).

### Option 2: Docker Compose

```bash
docker compose up -d --build
```

Open **http://localhost:3000**. The database, uploaded books, covers, and
watch folder all persist in `./data`. To auto-index an existing folder, mount
it into the watch directory (see the commented volume line in
`docker-compose.yml`):

```yaml
volumes:
  - ./data:/app/data
  - /path/to/your/Books:/app/data/watch
```

---

## Connecting Your E-Reader

Once Jackdaw is running on your network:

1. Open the web UI and go to **Settings → Devices & Sync**.
2. **Create a reader account** (username + password) — devices authenticate
   against these accounts.
3. The page shows **ready-to-copy LAN URLs** for the sync server and the OPDS
   catalog. Copy the URL you need.
4. On your device:

| Device | What to configure |
| --- | --- |
| **KOReader** | In Kosync settings, set the server URL and use your account. The `crosssync.koplugin` adds progress, session stats, clippings, and bookmark sync on top. |
| **CrossPoint 2.0 / Xteink** | Point the device's sync settings at the same server URL. Upload `reading_sessions.jsonl` directly in the UI, or use the Xteink webhook. |
| **Other e-readers / apps** | Subscribe to the OPDS catalog: `/opds/v2` (Readium-style), or `/opds/v1` for older KOReader builds. |

Session tracking note: `crosssync.koplugin` sends progress updates while
reading; Jackdaw reconciles live-tracked sessions automatically with measured
stats when they arrive. Live tracking can be toggled under
**Settings → Devices & Sync → Session Tracking Mode**.

---

## Configuration

Copy `.env.example` to `.env` (or set environment variables in Docker).

| Variable | Default | Description |
| --- | --- | --- |
| `PORT` | `3000` | HTTP port for the web app, API, OPDS, and sync endpoints |
| `JACKDAW_DATA_DIR` | `./data` | Root directory for `jackdaw.db`, uploads, covers, and temp files |
| `JACKDAW_WATCH_DIR` | `./data/watch` | Folder watched for automatic ebook indexing |
| `JACKDAW_SEED_SAMPLE_DATA` | `true` | Set to `false` to start with an empty library |
| `APP_URL` | — | Public/base URL when hosted behind a reverse proxy |
| `GEMINI_API_KEY` | — | Gemini API key for optional server-side AI metadata features |

---

## Features

### Library, Series & Sync
- **Archival Library & Watch Folder** — upload ebooks or auto-index a watched directory. Supports `.epub`, `.pdf`, `.cbz`, `.mobi`, `.azw3`, `.fb2`, and `.txt` with embedded metadata & cover extraction, SQLite FTS5 full-text search, sorting (including author last-name sort), duplicate detection/merging, and bulk editing.
- **Stacked Series View** — browse series as fanned cover stacks with real completion tracking, reading progress, a detailed series breakdown, and claimable **Series Bounties**.
- **Metadata Enrichment** — search and apply details and covers from **Google Books** and **Open Library**, individually or in batch for volumes missing metadata.
- **OPDS Server** — browse and download directly on e-readers via **OPDS v2** (`/opds/v2`) and **OPDS v1** (`/opds/v1`).
- **KOReader & CrossPoint Device Sync** —
  - Multi-user **Kosync** progress synchronization (`/kosync` and root routes).
  - Native **CrossPoint 2.0** and **KOReader** (`crosssync.koplugin` / `crosspoint.koplugin`) HTTP sync (`/api/v1/documents/*`, `/api/v1/stats/*`, `/api/v1/clippings`, `/api/v1/bookmarks`, `/api/v1/health`).
  - Direct upload for **CrossPoint** `reading_sessions.jsonl` logs and **Xteink** session webhooks.
- **Reading Stats & Settings** — track reading time, pages read, completion milestones, daily activity charts, and per-book session history. Manage accounts, LAN endpoints, watch folders, imports, and maintenance in the tabbed **Settings** view (**Devices & Sync**, **Library & Imports**, **Advanced**).

### Reader Guild (3D RPG Companion)
- **Interactive 3D Study Diorama** — a live Three.js procedural study room you can orbit, zoom, and reset — with animated lighting, floating motes, bookshelves, a carved desk, and matching 3D-rendered thumbnails across portraits, pet badges, wardrobe slots, store cards, and the item inspector.
- **Character Creator & Multiple Heroes** — create up to 4 heroes (one of each lineage: **Human**, **High Elf**, **Dwarven**, **Horned Kin**), pick an archetype (**Archivist**, **Navigator**, **Naturalist**, **Alchemist**) with unique stat/XP/coin perks, and customize head style, complexion, hairstyle, and hair color.
- **Attributes, Levels & Current-Read Persona** — synced sessions and finished books award XP, coins, and progress across 5 attributes (**Lore**, **Arcana**, **Endurance**, **Focus**, **Craft**) that shape your class title. Current-read personas tint your desk aura and familiar reactions by genre.
- **73 Collectible Items, Rarities & Stat Bonuses** — unlock and equip items across **Wardrobe & Pet** and the **Guild Store** (with live try-on in the 3D scene): 15 outfits, 11 hats, 12 accessories, 10 desk props, and 10 room backdrops. Progression up to **Level 60**, **common / uncommon / rare / legendary** tiers, with rare/legendary gear granting attribute bonuses.
- **Companion Familiars** — at **Level 4**, adopt a 3D familiar (**Owl**, **Fox**, **Cat**, **Bookworm Wyrm**) that levels up as you read and can be outfitted with 9 pet gear items, 3 toys, and 3 treats.
- **Quests, Series Bounties & Achievements** — 4 rotating weekly quests plus a Weekly Sweep Bonus, claimable series milestones, and **30 achievements** with XP, coins, and exclusive relics alongside customizable reading goals.

---

## Data & Backups

Everything Jackdaw needs is in the data directory (`./data` by default):

| Path | Contents |
| --- | --- |
| `jackdaw.db` | The whole database: library, users, progress, guild state |
| `uploads/` (or similar) | Uploaded ebook files |
| `covers/` | Extracted and downloaded cover art |
| `watch/` | Watched folder for automatic indexing |

To back up, **stop the server** (to avoid a torn database copy) and copy the
data directory:

```bash
cp -r data data-backup-$(date +%F)
```

To restore, stop the server, replace `jackdaw.db` (and `covers/`) with your
backup, and start again.

---

## Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start the development server on port `3000` (API + Vite HMR) |
| `npm run build` | Build the production client into `dist/` |
| `npm start` | Start the production server (`NODE_ENV=production`) |
| `npm run lint` | TypeScript type-check (`tsc --noEmit`) |
| `npm run migrate:library` | Reorganize library files into author/title folders (`--dry-run` supported) |

---

## Project Structure

```
server/          Express API, SQLite layer, ebook parsing, watchers
  kosync/        Kosync / CrossPoint sync: auth, matching, progress, handlers
  routes/        REST route modules (books, stats, settings, sync, guild)
shared/          Types and pure logic shared by server and client
src/             React client
  components/    Library, Stats, Settings, Guild views and modals
  guild3d/       Three.js scene builders (room, hero, familiar, props)
scripts/        One-off maintenance scripts
```

---

## Troubleshooting

**`npm install` fails while compiling `better-sqlite3`**
Your platform has no prebuilt binary. Install a toolchain: `python3`, `make`,
and `g++` (Debian/Ubuntu: `sudo apt install python3 make g++`; macOS:
`xcode-select --install`), then run `npm install` again.

**Port 3000 already in use**
Set `PORT=xxxx` in `.env`, or run `lsof -i :3000` (Linux/macOS) /
`netstat -ano | findstr :3000` (Windows) to find the process holding the port.

**Books aren't appearing from my watch folder**
Check that `JACKDAW_WATCH_DIR` points at a readable folder, that the files are
supported formats (`.epub`, `.pdf`, `.cbz`, `.mobi`, `.azw3`, `.fb2`, `.txt`),
and look at the server log for parse errors. In Docker, make sure the folder
is mounted into the container's watch path.

**Devices can't connect to the sync server**
Both server and device must be on the same network. Confirm the LAN URL shown
under **Settings → Devices & Sync**, that the device uses a Kosync account
created in that same tab, and that no firewall is blocking port `3000`.

**Getting 401 from sync endpoints**
Kosync accounts are separate from the web UI session. Create one under
**Settings → Devices & Sync** and make sure your device credentials match.

---

## Contributing

Contributions, bug reports, and feature requests are welcome. Please include
steps to reproduce and relevant server logs when reporting issues.

## License

[MIT](LICENSE) © 2026 catfarm
