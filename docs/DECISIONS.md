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
| better-auth, drizzle-orm, drizzle-kit, pglite | Named in the brief | None |
| pg, aws4fetch, zod | Postgres driver, signed links for R2 in 6 kB, checks on input | The AWS SDK, many times larger |
| The 24 seed works are rows in the database, owned by a house account | Search, likes, comments and the gallery then treat them like any other piece | A second path for files |
| Similarity compares every fingerprint, without an index | Exact, and simple. An index is only needed for many more pieces | HNSW |
| Own floor plan: a sunflower pattern with swaps between neighbours | Deterministic, leaves room around every piece, and needs no Python job | UMAP or t-SNE, which move everything when one piece arrives |
| A piece never stands more than 2 units from its first place | Small daily moves would add up otherwise. People find things where they left them | Limiting each move only |
| Distant pieces are real, very simple versions of their own form, about 1 kB each | Hundreds of pieces stay clearly different. Each square of the floor is one draw call | Instances of a few shared shapes, or pictures |
| Light and reflections of distant pieces are worked out in the shader | Thirty lamps and a second drawing of the room are too slow. A mirrored copy under the floor costs one draw call for each square | Real lamps and the reflector |
| The gallery camera keeps its heading | Dragging then always means the same, and nobody gets lost | A free camera |
| Close pieces share one set of materials, drawn once before the gallery opens | Preparing a new material stopped the picture for up to 0.6 s | A material for each piece |
| Pictures of uploaded pieces are drawn on the server, in software, when first asked for | Browsers without 3D and shared links need them, and a server has no graphics card. About 1 s each, then kept | A headless browser |
| News is sent as a count over server-sent events, only while the tab is seen | One small query every few seconds, and no message service | WebSockets |
| An embed is always seen as by a stranger, also by its owner | It can never show something private on another website | Using the session |
| `@electric-sql/pglite-pgvector` | pgvector for the local database | Comparing in JavaScript |
| sharp | Turns drawn pictures into WebP. Next.js uses it too | Pure JavaScript encoders |
| tsx (development only) | Runs the script that fills a test gallery with the server's own code | A second copy of that code |
| One Durable Object for each room, which never sees the database | It owns the clock and who is there. The site alone decides what may be played, and says so in signed notes that last two minutes | A room service with its own access rules, which could drift from the site's |
| Every message holds the whole state of the room | Small, and nobody who reconnects can have missed anything | Sending only changes |
| Commands start 350 ms ahead | The message reaches everyone before the moment comes, so all start together | Starting on arrival |
| The host's own player also follows the room | One path for everyone. The cost is a third of a second after pressing play | The host plays at once and the others catch up |
| Small differences change the speed by up to 3%, more than 80 ms jumps | 3% is half a semitone and gone in a few seconds. A bigger gap would take too long that way | Only jumps, which can be heard |
| Rooms are found only by their link, and guests need no account | A friend should be in with one click. A public list would need moderation | A list of open rooms |
| Whoever opened the room gets control back when they return, unless they gave it away | It is their room, and giving it away was a choice | First come, first served |
| A host who disappears keeps control for 8 seconds | A reload should not cost it. "Leave" passes it on at once | Passing it on at once, always |
| Room and piece are saved in one small table | When a piece is hidden, the site knows which rooms to tell | Asking every room |
| wrangler, `@cloudflare/workers-types` (development only) | Run and check the room service locally with Cloudflare's own runtime. Needs Node 22.19 | Cloudflare's Vitest plugin, which does not support Vitest 5 yet |
| Exports are drawn again in a second, hidden view | Any size, always on High, and the page itself does not flicker | Reading the visible canvas |
| Only the maker can export a piece, and everyone the site's own works | It is their work. A share link is an invitation to look, not to take | Export for everyone |
| Videos are WebM, and MP4 only where there is nothing else | Edge on Windows says it can record MP4, then the whole tab crashes, also with a plain 2D canvas | MP4 first |
| The exported 3D file uses standard glTF materials | Other programs do not know our shaders. The colours come along, veins and brushing do not | Baking textures |
| A small service worker that only knows one page | The brief asks for a designed offline state. Everything else always comes from the network, so nothing can be out of date | Caching the whole site |
| No Motion library | CSS transitions and React's `<ViewTransition>` cover every movement in the interface, and 3D movement follows the audio clock | Motion, as in the brief |
| No KTX2 or Meshopt | There are no texture or model files. Everything is made in code | Compressing nothing |
| One set of reference pictures for the look tests | On Low with WebGL, a real graphics card and software drawing agree within 1% of the pixels | A set for each system |
| `three`'s own GLTFExporter | Already installed | Writing the format by hand |
| WebGL on Low when WebGPU has no graphics card behind it | Browsers can offer a WebGPU that runs on the processor. Imitated on this computer, it took 14 s to show a piece, and WebGL took 2 s | Trusting every WebGPU |
| No video from a computer that draws fewer than 5 pictures a second | A recording lasts 10 real seconds, so it came out empty or as a row of stills | Drawing slowly and joining the pictures, which needs an encoder |
| The live site is a showcase, with `ACCOUNTS=off` | Email to visitors needs a domain, and the audio worker a host that runs all day. Without them, sign-up would fail | Showing buttons that cannot work |
