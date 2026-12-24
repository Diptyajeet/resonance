# Resonance

Every song becomes a sculpture, grown from its rhythm, pitch and energy.

![A glass ribbon, a lacquered flower, a standing stone and a school of metal blades, all grown from one track](docs/visual-log/m2/families-final.png)

One track, four families. **Status: milestone 4 of 6.** You can grow sculptures from your own tracks, share them and walk through a gallery of them. There are no listening rooms yet. [docs/PROGRESS.md](docs/PROGRESS.md) says what comes next.

## What works

- Measures tempo, beats, key, timbre, sections and repeats, and says so when a key or pulse is unclear
- Takes your own MP3, WAV, FLAC, OGG or M4A file, or a recording from the browser, and grows its sculpture in front of you
- Keeps pieces private until you share them by link or list them publicly. You choose name, family and material
- Loses no work when the analysis stops in the middle: another worker takes over
- Shows all public pieces in one dark gallery, where music that sounds alike stands close together. The same pieces are also a searchable list
- Names similar pieces and says what they share
- Likes, follows, collections, comments pinned to a moment, and news that arrives by itself
- A small player for other websites
- Grows one of four families from those measurements. The same track always gives the same form
- The sculpture follows the music. Drag along it to move through the track, or beside it to turn it
- "Read the form" explains what each part means
- Adjusts the picture quality to your computer. Without 3D, a still picture takes its place and everything else still works

## Quick start

You need Node 22.12 or newer, [pnpm](https://pnpm.io) and [uv](https://docs.astral.sh/uv/). No accounts, Docker or compiler.

```sh
pnpm install
pnpm audio:install
pnpm dev
```

Open <http://localhost:3100>. After installation this works without internet. Your account, tracks and database stay in `.data`, and the link that confirms your address appears in the terminal.

| Command | Does |
|---|---|
| `pnpm test` | Form, server, permission, queue and audio tests |
| `pnpm build`, then `pnpm test:e2e` | Browser tests on the production build |
| `pnpm lint`, `pnpm typecheck`, `pnpm contract:check` | Code checks |
| `pnpm bench:gallery`, `bench:frames`, `bench:sync`, `bench:audio` | Measurements. See [docs/BENCHMARKS.md](docs/BENCHMARKS.md) |
| `pnpm seed` | Composes, encodes and analyses the 24 tracks again |

## Measured results

From [docs/BENCHMARKS.md](docs/BENCHMARKS.md): Intel Core Ultra 5 125H with integrated graphics, 24 December 2026.

| Measure | Result |
|---|---|
| Light on the sculpture against the sound, over 10 minutes | 8 ms median error, 37 ms at worst, no build-up |
| Each family, Medium, 1440x900 | 60 frames a second, the browser's limit |
| Gallery of 1,000 pieces, Medium, 1440x900 | 60 frames a second, a few single frames missed, 87 draw calls at most |
| Download before the gallery appears | 0.79 MB |
| Undertow, High | 38 frames a second |
| Analysis of a 10-minute track | 31.7 s, 422 MB peak |

## Limitations

- Never deployed. The online storage (R2), database and email are written but have not been tried with real accounts
- The picture of an uploaded piece is drawn when someone first asks for it. That takes about a second, so a new list fills in slowly once
- The gallery was measured with 1,000 pieces. The daily tidying compares every pair, so far larger galleries need another method
- A link to a sound file that was already opened keeps working for up to an hour after the piece is made private
- High is too slow for the integrated graphics it was tested on
- Tested in Edge on one Windows laptop. Phones, Safari and Firefox are untested
- Tempo may be counted at half or double speed
- Accuracy is tested on synthesised music only, not on real recordings
- The CI workflow has not run yet, because the repository has no remote

More: [how it is built](docs/ARCHITECTURE.md), [what each shape means](docs/FORM.md), [security](docs/SECURITY.md)
