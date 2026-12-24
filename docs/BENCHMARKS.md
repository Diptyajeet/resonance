# Benchmarks

**Machine:** Intel Core Ultra 5 125H with integrated graphics, 16 GB RAM, Windows 11. Other programs were open.
**Date:** 24 December 2026

## Sync with the sound

`pnpm build`, `pnpm start`, then `pnpm bench:sync`. A track that clicks once a second replaces Undertow. The sound meter marks each click with the audio device's clock. The error is the distance between the light on the sculpture and the whole second at that moment. Medium, 1440x900, Edge without a visible window.

| Measure | Result |
|---|---|
| Length | 10 minutes |
| Clicks measured | 582 of 599 |
| Median error | 8.2 ms |
| 95th percentile | 24.8 ms |
| Worst | 37.3 ms |
| Change between the first and last 30 clicks | -3.5 ms |

One frame lasts 16.7 ms. The other 17 clicks were not caught. A click lasts 30 ms, so it can fall between two frames when one is late, but the cause was not checked.

This covers the path from the sound data to the picture that is drawn. The delay of the speakers and the screen is the browser's estimate and was not measured from outside. The browser was muted.

## Two browsers in one listening room

This is the "done when" of milestone 5. `pnpm build`, then `pnpm bench:rooms`. It takes about 80 seconds and starts its own app.

Two separate Edge programs on one computer enter the same room. The track is replaced by one that clicks four times a second. In each browser, a listener between the track and the speakers notes the exact sample where a click begins, and the audio device says when that sample is heard. None of the app's own timing is used. Three runs in a row on 24 December 2026:

| Difference between the two browsers | Median | 95th percentile | Worst | Clicks |
|---|---|---|---|---|
| One start, then 28 seconds left alone | 1.3 to 4.7 ms | 1.4 to 4.7 ms | 4.8 ms | 333 |
| After 8 jumps by the host, once together again | 3.4 to 6.0 ms | 6.0 to 8.7 ms | 14.0 ms | 220 |
| Coming in while the music plays, 3 times, once in time | 1.6 to 6.2 ms | 5.9 to 6.5 ms | 6.6 ms | 131 |

| Other measure | Result |
|---|---|
| Drift over those 28 seconds | 0.0, 0.0 and 1.3 ms |
| From the host's jump until both are within 20 ms | 0.50 to 0.74 s, of which 0.35 s is the planned start |
| From coming in until within 20 ms | 0.59 to 0.89 s |
| One browser pushed 100 ms out of time on purpose | Seen as 98 to 100 ms, back within 20 ms after 0.23 to 0.37 s |

Each start lands a few milliseconds differently and then stays there, because differences under 8 ms are left alone. An earlier run, before the last change, reached 16.6 ms at worst after a jump. The rows "once together" leave out the moments before that, which the second table shows.

Both browsers used the same speakers and the same clock. Across the internet, the clock can be wrong by up to half the difference between the way there and the way back. That was not measured.

## Many people at once

`pnpm bench:load`: 500 connections in 20 rooms from one Node program, on the same computer as the server. Everyone pings every 4 seconds and pulses every 3, which is far more than people do.

| Measure | Result |
|---|---|
| 500 people entering at once | 1.8 s |
| Answer to a ping | 8.5 ms median, 23 ms at the 95th percentile |
| Pulses delivered | 4,162 a second, 9.9 ms median, 23 ms at the 95th percentile |
| Connections lost | 0 |
| One square of the gallery, 10 readers without a pause | 133 a second, 72 ms median, 105 ms at the 95th percentile |

While all 500 enter, answers take up to half a second. This is Cloudflare's runtime on a laptop and says little about their servers.

## Frame rate

`pnpm bench:frames`. Edge without a visible window, 1440x900 at device scale 2, 4 seconds each, pieces turning but not playing. The browser limits the rate to 60, so these numbers do not show how much time is to spare.

| View | Tier | Backend | Frames a second | Median | 95th percentile |
|---|---|---|---|---|---|
| Undertow, ribbon | Medium | WebGPU | 60 | 16.7 ms | 16.7 ms |
| Undertow, ribbon | Medium | WebGL 2 | 60 | 16.7 ms | 16.8 ms |
| Undertow, ribbon | Low | WebGL 2 | 60 | 16.7 ms | 16.7 ms |
| Undertow, ribbon | High | WebGPU | 38 | 33.2 ms | 33.4 ms |
| Paper Lanterns, bloom | Medium | WebGPU | 60 | 16.7 ms | 16.7 ms |
| Quarry, monolith | Medium | WebGPU | 60 | 16.7 ms | 16.7 ms |
| Shoal, swarm | Medium | WebGPU | 60 | 16.7 ms | 16.7 ms |
| All four families | Medium | WebGPU | 60 | 16.7 ms | 16.7 ms |

High misses the target on this machine. It is meant for faster graphics cards, which have not been tested.

## Gallery with 1,000 sculptures

This is the "done when" of milestone 4. 24 seed works and 976 test pieces, whose analyses are made by changing those of the seeds. To repeat it, in Git Bash or on Linux:

```sh
DATA_DIR=/an/empty/folder pnpm --filter @resonance/web fill:gallery
pnpm build
DATA_DIR=/an/empty/folder pnpm start
pnpm bench:gallery
```

Edge without a visible window, 1440x900 at device scale 2, a fresh browser for each setting. "Flying" is a wide loop for 6 seconds with new areas loading and the distance changing. "Visiting" opens a new piece every 1.5 seconds.

| Tier, backend | View | Frames a second | 95th percentile | Longest | Frames under 45 fps | Most draw calls |
|---|---|---|---|---|---|---|
| Medium, WebGPU | Standing | 60 | 16.7 ms | 17.8 ms | 0 of 181 | 76 |
| Medium, WebGPU | Flying | 60 | 16.7 ms | 33.4 ms | 3 of 358 | 87 |
| Medium, WebGPU | Visiting | 60 | 16.7 ms | 33.3 ms | 1 of 360 | 85 |
| Medium, WebGL 2 | Standing | 59 | 16.8 ms | 66.7 ms | 1 of 178 | 76 |
| Medium, WebGL 2 | Flying | 60 | 16.8 ms | 33.3 ms | 1 of 360 | 87 |
| Medium, WebGL 2 | Visiting | 60 | 16.7 ms | 33.4 ms | 2 of 359 | 85 |
| Low, WebGL 2 | Standing | 60 | 16.8 ms | 16.9 ms | 0 of 181 | 63 |
| Low, WebGL 2 | Flying | 60 | 16.8 ms | 33.3 ms | 1 of 360 | 74 |
| Low, WebGL 2 | Visiting | 60 | 16.7 ms | 16.8 ms | 0 of 361 | 72 |

| Measure | Result | Target |
|---|---|---|
| Download before the first view | 0.79 MB (0.91 and 0.94 MB in earlier runs) | under 4 MB |
| Download after flying | 1.81 MB | |
| Draw calls | 87 at most | under 150 |
| Script memory after each of four flights | 19, 18, 18, 18 MB | no steady growth |
| Meshes on the graphics card after each flight | 55, 51, 49, 49 | no steady growth |

The rate itself meets the target of 60. Single frames were missed, so "never below 45" holds for the average of each view and not for every frame.

One run that started right after a build was much worse: 41 frames a second while flying on Medium with WebGPU, and 42 while visiting. The same code gave 60 a few minutes later. A busy computer is the likely cause, but it was not checked further. High was not measured here.

## Download

The entrance loads 0.74 MB before anything is played, 3D included.

## Audio analysis

`pnpm bench:audio`, using synthesised music. File decoding is not included. The stills were being rendered at the same time.

| Track | Time | Peak memory |
|---|---|---|
| 10 minutes | 31.7 s | 422 MB |
