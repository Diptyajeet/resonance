# Decisions

| Choice | Reason | Rejected |
|---|---|---|
| TypeScript 6.0 | `typescript-eslint` and `eslint-config-next` accept versions below 6.1 | 7.1, the newest |
| Python 3.13 or newer, developed on 3.14 | librosa 1.1 needs 3.13. Every dependency has a ready-made Windows package, and `no-build` enforces that | 3.12 |
| PyAV for decoding | One package reads all five formats and brings its own FFmpeg | A separate FFmpeg install |
| Own beat tracker and tuning estimate | librosa's versions compile on first use, which made one analysis take about a minute here. Ours take milliseconds and follow the same published method | librosa's |
| Notes from spectral peaks only | Counting every frequency let drums vote for all 12 notes, and gave a wrong key with high confidence | Standard chroma |
| Bass helps to choose the key | A minor and C major share all their notes. The lowest held note usually settles it | Note counts alone |
| Say "Key unclear" when two keys are close | The brief: never label a guess as fact. Undertow is such a case | Always naming the best guess |
| Accept half tempo for very fast music | A steady 172 is also a steady 86, and listeners disagree | Tuning until one test passes |
| Loudness by gated level, not LUFS | Only a steady level is needed here, and it is much simpler | BS.1770 |
| WebGPURenderer with TSL | All M1 effects work on WebGPU and on its WebGL 2 fallback. See `GRAPHICS.md` | Classic WebGL and GLSL |
| Glass drawn in two layers | Three.js transmission cannot show one glass object through another. Drawing the inner walls first solves that | Transmission alone |
| Port 3100 | 3000 is often taken | 3000 |
| Edge for browser scripts on Windows | It is always installed and reaches the graphics card. Playwright's own Chromium does not start on the owner's machine | Bundled Chromium |
| Analyses of the seed tracks are committed | The site and the tests work without running Python first | Generating at install |
