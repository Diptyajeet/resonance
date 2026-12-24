# Resonance

**Every song becomes a sculpture, grown from its rhythm, pitch and energy.**

### [Open the live site](https://resonance-sculptures.vercel.app)

[![CI](https://github.com/Diptyajeet/resonance/actions/workflows/ci.yml/badge.svg)](https://github.com/Diptyajeet/resonance/actions/workflows/ci.yml)
[![Licence: MIT](https://img.shields.io/badge/licence-MIT-blue.svg)](LICENSE)

![A glass sculpture turns and lights up as its music plays, then a gallery of many, a new one growing, and friends as small lights around one](docs/demo.gif)

Upload a track, and Resonance measures it and grows a 3D sculpture from the result. The sculpture moves with the music, stands in a shared gallery near music that sounds alike, and can be listened to together with friends. The same track always gives the same form.

| | [Live site](https://resonance-sculptures.vercel.app) | [On your computer](#getting-started) |
|---|---|---|
| 24 sculptures with their music, 3D gallery, search | Yes | Yes |
| Save as picture, video or 3D file, player for other websites | Yes | Yes |
| Grow a sculpture from your own track | No | Yes |
| Accounts, likes, comments, listening rooms | No | Yes |

The live site is a free showcase. Uploads and accounts need paid or extra services, so they are switched off there. On your own computer everything works, without API keys or Docker. You can also [watch the recording](docs/demo.mp4) (29 seconds, no sound).

**Contents:** [Features](#features) · [Built with](#built-with) · [How it works](#how-it-works) · [Getting started](#getting-started) · [Commands](#commands) · [Problems and fixes](#problems-and-fixes) · [Measured results](#measured-results) · [Limitations](#limitations) · [Documents](#documents)

## Features

![A glass ribbon, a lacquered flower, a standing stone and a school of metal blades, all grown from one track](docs/visual-log/m2/families-final.png)

*One track, four families: Ribbon, Bloom, Monolith and Swarm.*

**From sound to form**
- Measures tempo, beats, key, timbre, sections and repeats, and says so when a key or pulse is unclear
- Takes an MP3, WAV, FLAC, OGG or M4A file, or a recording from the browser
- "Read the form" explains what each part of a sculpture means

**Play and share**
- The sculpture follows the music. Drag along it to move through the track, or beside it to turn it
- Pieces are private until you share them by link or list them publicly
- Save a sculpture as a 3840x2160 picture, a silent 10 second video or a 3D file
- A small player for other websites

**Discover together**
- One dark gallery of all public pieces, where similar music stands close together. It is also a searchable list
- Similar pieces, with what they share, plus likes, follows, collections and comments pinned to a moment
- Listening rooms: everyone hears the same moment, and friends appear as small lights around the sculpture

**Made to hold up**
- When an analysis stops in the middle, another worker takes over and no work is lost
- Picture quality adapts to your computer. Without 3D, a still picture takes its place and everything else still works
- Keyboard use, reduced motion and accessibility are covered by automated tests

| The gallery, filled with 1,000 test pieces | A listening room |
|---|---|
| ![Many sculptures on a dark floor](docs/visual-log/m4/gallery-final-1920.png) | ![A sculpture with friends as lights around it](docs/visual-log/m5/room-final.png) |

## Built with

| Part | Technology |
|---|---|
| Web app | Next.js 16, React 19, TypeScript, Tailwind CSS 4. Hosted on Vercel |
| 3D | three.js with WebGPU and a WebGL 2 fallback, React Three Fiber |
| Data | Postgres with pgvector, Drizzle ORM. Neon online, PGlite on your own computer |
| Accounts | Better Auth |
| Audio analysis | Python, FastAPI, librosa, NumPy, SciPy |
| Listening rooms | Cloudflare Workers and Durable Objects |
| Tests | Vitest, fast-check, Playwright, axe, pytest |

## How it works

```mermaid
flowchart LR
  B["Browser<br/>3D, sound"] -->|"HTTPS"| N["Web app<br/>Next.js"]
  B -->|"upload in parts"| S[("Files<br/>R2 or a local folder")]
  N --> P[("Postgres<br/>or PGlite")]
  A["Audio service<br/>Python"] -->|"asks for work, reports"| N
  A -->|"reads the track"| S
  N -->|"live progress"| B
  B <-->|"WebSocket"| D["Listening rooms<br/>Durable Objects"]
```

1. The browser sends the track in parts, straight to the file storage.
2. The audio service picks up the job, measures the track and reports its progress.
3. The measurements become a sculpture, always in the same way, and the browser draws it.

[One upload, followed through every layer](docs/ARCHITECTURE.md) has the details.

```text
apps/web          Site, API, database and 3D view
apps/rooms        Listening rooms
packages/form     Turns measurements into a sculpture
packages/shared   Types shared by the parts
services/audio    Audio analysis in Python
scripts           Start, measure and record
docs              Everything written about the project
```

## Getting started

### 1. Install the tools

You need [Git](https://git-scm.com/downloads), [Node.js](https://nodejs.org) 22.19 or newer, [pnpm](https://pnpm.io/installation) and [uv](https://docs.astral.sh/uv/getting-started/installation/). uv downloads Python by itself if it is missing.

With Node.js installed, this adds pnpm:

```sh
npm install -g pnpm
```

This adds uv on Windows. For other systems, follow the uv link above.

```powershell
winget install astral-sh.uv
```

Then close the terminal and open a new one, so that it finds the new tools.

### 2. Download the project

```sh
git clone https://github.com/Diptyajeet/resonance.git
cd resonance
```

### 3. Install the packages

```sh
pnpm install
pnpm audio:install
```

### 4. Start it

```sh
pnpm dev
```

Open <http://localhost:3100>. The first start can take up to a minute. Press `Ctrl+C` in the terminal to stop everything.

### 5. Grow your first sculpture

1. Press play on the first page, or walk through the gallery. Neither needs an account.
2. Choose **Create** and sign up with any address. No email is sent: **the link that confirms the address appears in the terminal**. Open it.
3. Go back to **Create**, choose a track of up to 10 minutes and 40 MB, and watch it grow. No track at hand? Use one from `apps/web/public/tracks`.
4. Share it with a link, then choose **Listen together** and open the room in a second browser window.

Your account, tracks and database stay in the `.data` folder on your computer. After installation, no internet is needed.

### Settings

None are needed. [`.env.example`](.env.example) lists them all, for example `ADMIN_EMAILS` for the admin page. To put the site online, follow [docs/OWNER_TODO.md](docs/OWNER_TODO.md).

## Commands

| Command | Does |
|---|---|
| `pnpm dev` | Starts everything for development |
| `pnpm build`, then `pnpm start` | Starts the faster production build |
| `pnpm test` | Form, server, permission, queue, room and audio tests |
| `pnpm build`, then `pnpm test:e2e` | Browser tests on the production build. Stop the app first |
| `pnpm lint`, `pnpm typecheck`, `pnpm contract:check` | Code checks |
| `pnpm bench:pages`, `bench:rooms`, `bench:load`, `bench:gallery`, `bench:frames`, `bench:sync`, `bench:audio` | Measurements. See [docs/BENCHMARKS.md](docs/BENCHMARKS.md) |
| `pnpm demo` | Records the demo again |
| `pnpm seed` | Composes, encodes and analyses the 24 tracks again |

The browser tests use Microsoft Edge on Windows. On Linux, first run `pnpm --filter @resonance/web exec playwright install --with-deps chromium`.

## Problems and fixes

| Problem | Fix |
|---|---|
| `pnpm` or `uv` is not recognised | Open a new terminal after installing them |
| Port 3100, 8011 or 8012 is in use | Stop the other copy of the app, or the program that holds the port. `AUDIO_PORT` and `ROOMS_PORT` move the last two |
| An upload waits at the start | The audio service is still loading. The first time, this can take most of a minute |
| No confirmation email arrives | That is expected. The link is in the terminal, or in `.data/mail.jsonl` |
| `relation "account" already exists` | The local database comes from an older version. Stop the app, rename `.data/db` and start again. This begins with an empty database |
| The 3D view is slow | Set **Picture** to Low or Still picture |

## Measured results

Intel Core Ultra 5 125H with integrated graphics, 24 December 2026. How each number was measured, including the misses, is in [docs/BENCHMARKS.md](docs/BENCHMARKS.md).

| Measure | Result |
|---|---|
| Light on the sculpture against the sound, over 10 minutes | 8 ms median error, 37 ms at worst, no build-up |
| Two browsers in one listening room, on one computer | 1 to 6 ms apart (median of each run), 9 ms at the 95th percentile, no build-up |
| Each family, Medium, 1440x900 | 60 frames a second, the browser's limit |
| Gallery of 1,000 pieces, Medium, 1440x900 | 60 frames a second, a few single frames missed, 87 draw calls at most |
| Download before the gallery appears | 0.79 MB |
| Undertow, High | 37 to 38 frames a second |
| Main pages on an imitated slow phone | First view after 0.8 s, 3D after 7 to 8 s, a press answered within 96 ms |
| Memory after ten walks through eight views | Script 13 to 16 MB. Graphics process 625 to 845 MB, not explained |
| Analysis of a 10-minute track | 31.7 s, 422 MB peak |

## Limitations

- Listening rooms were measured with two browsers on one computer, not across the internet or with Bluetooth speakers. A browser that does not report the delay of its speakers cannot correct for it
- Only the showcase is online. The online storage (R2), room service, email and audio worker are written but have not been tried with real accounts
- The live site's database sleeps when nobody visits, so the first gallery visit after a pause takes longer
- The picture of an uploaded piece is drawn when someone first asks for it. That takes about a second, so a new list fills in slowly once
- The gallery was measured with 1,000 pieces. The daily tidying compares every pair, so far larger galleries need another method
- A link to a sound file that was already opened keeps working for up to an hour after the piece is made private
- Graphics memory rose slowly over ten walks through the site, and the cause was not found
- Saved videos are WebM, because Edge crashed while recording MP4. Some programs need them converted
- High is too slow for the integrated graphics it was tested on
- Tried by hand in Edge on one Windows laptop only. The automated tests also run in Chromium on Linux. Phones, Safari and Firefox are untested
- Tempo may be counted at half or double speed
- Accuracy is tested on synthesised music only, not on real recordings

## Documents

| Document | About |
|---|---|
| [Architecture](docs/ARCHITECTURE.md) | How the parts work together |
| [Form](docs/FORM.md) | What each shape means |
| [Graphics](docs/GRAPHICS.md) | How the 3D view is drawn, and what it costs |
| [Security](docs/SECURITY.md) | Accounts, private pieces and uploads |
| [Decisions](docs/DECISIONS.md) | What was chosen, and why |
| [Benchmarks](docs/BENCHMARKS.md) | All measurements |
| [Study guide](docs/STUDY_GUIDE.md) | A reading order and 25 questions with answers |
| [Putting it online](docs/OWNER_TODO.md) | Every step to host it |

## Licence

[MIT](LICENSE), by Diptyajeet Kar. The 24 tracks and all pictures were made in code for this project. The font has its own licence, see [credits](docs/CREDITS.md).
