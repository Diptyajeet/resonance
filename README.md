# Resonance

Every song becomes a sculpture, grown from its rhythm, pitch and energy.

![A glass ribbon, a lacquered flower, a standing stone and a school of metal blades, all grown from one track](docs/visual-log/m2/families-final.png)

One track, four families. **Status: milestone 2 of 6.** You can play the 24 tracks and explore their sculptures. There is no upload, login or public gallery yet. [docs/PROGRESS.md](docs/PROGRESS.md) says what comes next.

## What works

- Measures tempo, beats, key, timbre, sections and repeats, and says so when a key or pulse is unclear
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

Open <http://localhost:3100>. After installation this works without internet.

| Command | Does |
|---|---|
| `pnpm test` | Form, player and audio tests |
| `pnpm build`, then `pnpm test:e2e` | Browser tests on the production build |
| `pnpm lint`, `pnpm typecheck`, `pnpm contract:check` | Code checks |
| `pnpm seed` | Composes, encodes and analyses the 24 tracks again |

## Measured results

From [docs/BENCHMARKS.md](docs/BENCHMARKS.md): Intel Core Ultra 5 125H with integrated graphics, 24 December 2026.

| Measure | Result |
|---|---|
| Light on the sculpture against the sound, over 10 minutes | 8 ms median error, 37 ms at worst, no build-up |
| Each family, Medium, 1440x900 | 60 frames a second, the browser's limit |
| Undertow, High | 38 frames a second |
| Analysis of a 10-minute track | 31.7 s, 422 MB peak |

## Limitations

- High is too slow for the integrated graphics it was tested on
- Tested in Edge on one Windows laptop. Phones, Safari and Firefox are untested
- Tempo may be counted at half or double speed
- Accuracy is tested on synthesised music only, not on real recordings
- The CI workflow has not run yet, because the repository has no remote

More: [how it is built](docs/ARCHITECTURE.md), [what each shape means](docs/FORM.md)
