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
| Accept half or double tempo | A steady 108 is also a steady 54, and listeners disagree. Iron Garden and Basalt are such cases | Tuning until one test passes |
| Loudness by gated level, not LUFS | Only a steady level is needed here, and it is much simpler | BS.1770 |
| WebGPURenderer with TSL | All M1 effects work on WebGPU and on its WebGL 2 fallback. See `GRAPHICS.md` | Classic WebGL and GLSL |
| Glass drawn in two layers | Three.js transmission cannot show one glass object through another. Drawing the inner walls first solves that | Transmission alone |
| Port 3100 | 3000 is often taken | 3000 |
| Edge for browser scripts on Windows | It is always installed and reaches the graphics card. Playwright's own Chromium does not start on the owner's machine | Bundled Chromium |
| Analyses of the seed tracks are committed | The site and the tests work without running Python first | Generating at install |
| Seed tracks and their analyses are committed (about 20 MB) | The site deploys without Python | Rendering during the build |
| Seed tracks are MP3 at 96 kbps | Every browser plays it. The analysis reads the same MP3 the visitor hears | Opus, smaller but less widely supported |
| The clock is the audio element, minus the output delay | One source of time, and seeking is built in | Web Audio buffers, which must be decoded whole |
| Start and end of a track help to choose the key | They settled relative keys such as D major and B minor, which note counts cannot | Note counts and bass alone |
| One monolith groove for every four beats | One for each beat was finer than the screen could show and looked like corrugated card | One for each beat |
| Leaning pins with a centred foot | The foot stays still while the piece turns, even when its weight is to one side | A foot under the lowest point |
| Shared memory headers on every page | The live meter then costs no messages. It falls back to messages without them | Messages only |
| The tier never rises while running | The screen's refresh rate hides spare time, so a rise would be a guess | Stepping up and down |
| axe for accessibility tests | The brief asks for it. Development only | None |
| The queue is a Postgres table | It commits together with the piece it belongs to, and nothing else has to run | Redis or a queue service |
| The worker asks for work | It needs no public address, and a busy worker is never pushed. It has to run all the time | The web app calling the worker |
| A private piece answers "not found", also to admins | "Not allowed" would confirm that it exists | 403 |
| Pieces start private | Nothing is shared by accident. New accounts are offered a link first, not the public list | Starting as unlisted, as the brief suggests |
| Growth plays after measuring, in stages | The measurements arrive within a second of each other at the end. Each stage uses only what was known by then | Pretending to draw during the analysis |
| Uploads in 5 MB parts | The smallest that R2 allows. A lost connection costs one part | One request |
| Recordings are turned into WAV in the browser | Browser recordings have no length and cannot be moved through | Uploading them as they are |
| Pages are made for each request | A strict Content Security Policy needs a fresh nonce every time | Pages built ahead of time |
| Visitors' addresses are kept only as keyed hashes | Limits and play counts need to tell visitors apart, not know who they are | Plain addresses |
| Similar pieces wait for M4 | Nothing uses pgvector before the gallery | Adding it now |
| better-auth, drizzle-orm, drizzle-kit, pglite | Named in the brief | None |
| pg, aws4fetch, zod | Postgres driver, signed links for R2 in 6 kB, checks on input | The AWS SDK, many times larger |
