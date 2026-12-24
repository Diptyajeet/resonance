# Resonance

Every song becomes a sculpture, grown from its rhythm, pitch and energy.

![A coiled red glass ribbon on a steel pin in a dark room](docs/visual-log/m1/frame-final.png)

**Status: milestone 1 of 6.** The path from sound to form works. There is no playback, upload, login or gallery yet. [docs/PROGRESS.md](docs/PROGRESS.md) says what comes next.

## What works

- Measures tempo, beats, key, timbre, sections and repeats, and says so when a key or pulse is unclear
- Grows a glass ribbon from those measurements. The same track always gives the same form
- Three original tracks, made in code
- Runs on WebGPU or WebGL 2, with a still picture when neither is available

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
| `pnpm test` | Form and audio tests |
| `pnpm build`, then `pnpm test:e2e` | Browser tests on the production build |
| `pnpm lint`, `pnpm typecheck`, `pnpm contract:check` | Code checks |
| `pnpm seed` | Renders the tracks to `seed-audio/` and analyses them again |

## Measured results

From [docs/BENCHMARKS.md](docs/BENCHMARKS.md): Intel Core Ultra 5 125H with integrated graphics, 24 December 2026.

| Measure | Result |
|---|---|
| Style frame, Medium, 1440x900 | 59 frames a second |
| Three sculptures, Medium | 55 frames a second |
| Style frame, High | 18 frames a second |
| Analysis of a 10-minute track | 31.7 s, 422 MB peak |

## Limitations

- Only the Ribbon family and the glass material exist
- High is too slow for integrated graphics, and the tier is not chosen automatically yet
- Very fast music may be counted at half its tempo
- Accuracy is tested on synthesised music only, not on real recordings
- The CI workflow has not run yet, because the repository has no remote
