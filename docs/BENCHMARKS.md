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

## Download

The entrance loads 0.74 MB before anything is played, 3D included.

## Audio analysis

`pnpm bench:audio`, using synthesised music. File decoding is not included. The stills were being rendered at the same time.

| Track | Time | Peak memory |
|---|---|---|
| 10 minutes | 31.7 s | 422 MB |
