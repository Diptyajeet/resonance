# Benchmarks

**Machine:** Intel Core Ultra 5 125H with integrated graphics, 16 GB RAM, Windows 11. Other programs were open.
**Date:** 24 December 2026

## Frame rate

`pnpm build`, `pnpm start`, then `pnpm bench:frames`. Edge without a visible window, 1440x900 at device scale 2, 5 seconds each. The browser limits the rate to 60, so these numbers do not show how much time is to spare.

| View | Tier | Backend | Frames a second | Median | 95th percentile |
|---|---|---|---|---|---|
| Style frame | Medium | WebGPU | 59 | 16.7 ms | 16.9 ms |
| Style frame | Medium | WebGL 2 | 60 | 16.7 ms | 16.8 ms |
| Style frame | Low | WebGL 2 | 60 | 16.7 ms | 16.8 ms |
| Style frame | High | WebGPU | 18 | 49.9 ms | 100.0 ms |
| Three studies | Medium | WebGPU | 55 | 16.7 ms | 33.3 ms |

High misses the target on this machine. It is meant for faster graphics cards, which have not been tested.

## Audio analysis

`pnpm bench:audio`, using synthesised music. File decoding is not included. The stills were being rendered at the same time.

| Track | Time | Peak memory |
|---|---|---|
| 10 minutes | 31.7 s | 422 MB |
