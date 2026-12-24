# Study guide

## Reading order

Follow the data, from a sound file to a picture. Each step takes 10 to 30 minutes.

1. [`services/audio/resonance_audio/schema.py`](../services/audio/resonance_audio/schema.py): what an analysis contains. Everything else either makes this or reads it
2. [`services/audio/resonance_audio/analyse.py`](../services/audio/resonance_audio/analyse.py): start at `analyse_samples`, then `_rhythm`, `_key` and `_structure`
3. [`packages/form/src/index.ts`](../packages/form/src/index.ts), then [`ribbon.ts`](../packages/form/src/ribbon.ts): from an analysis to a mesh. [`FORM.md`](FORM.md) lists what each part means
4. [`apps/web/lib/player.ts`](../apps/web/lib/player.ts) and [`motion.ts`](../apps/web/lib/motion.ts): one clock, and movement that only reads it
5. [`apps/web/components/stage.tsx`](../apps/web/components/stage.tsx), then [`scene.tsx`](../apps/web/components/scene.tsx) and [`lib/materials.ts`](../apps/web/lib/materials.ts): the picture
6. [`apps/web/server/http.ts`](../apps/web/server/http.ts) and [`sculptures.ts`](../apps/web/server/sculptures.ts): who may call what, and who may see what
7. [`apps/web/server/uploads.ts`](../apps/web/server/uploads.ts), [`jobs.ts`](../apps/web/server/jobs.ts) and [`services/audio/resonance_audio/worker.py`](../services/audio/resonance_audio/worker.py): the queue, seen from both sides
8. [`apps/web/server/layout.ts`](../apps/web/server/layout.ts) and [`apps/web/lib/gallery/world.ts`](../apps/web/lib/gallery/world.ts): the gallery
9. [`apps/rooms/src/state.ts`](../apps/rooms/src/state.ts) and [`apps/web/lib/together/room-player.ts`](../apps/web/lib/together/room-player.ts): listening together
10. The tests. [`access.test.ts`](../apps/web/test/server/access.test.ts) and [`worker-death.test.ts`](../apps/web/test/server/worker-death.test.ts) say most about what the project promises

A good first exercise: change `turns` in `ribbon.ts`, run `pnpm test`, and see which promises still hold. Then raise `FORM_VERSION` and read why it exists.

## 25 questions

### The whole

**1. What happens between choosing a file and seeing a sculpture?**
The browser uploads parts straight to storage. The server checks the first bytes, then saves the piece and a job in one transaction. A Python worker claims the job and returns measurements. The browser builds the mesh from them in a Web Worker. See [`ARCHITECTURE.md`](ARCHITECTURE.md) and [`uploads.ts`](../apps/web/server/uploads.ts), `finishUpload`.

**2. Why is the audio service in Python, and why may it not touch the database?**
librosa, NumPy and scikit-learn are there. It asks the web app for work instead of reading tables, so one program owns the data and its rules. That also suits PGlite, which takes one connection. See [`worker.py`](../services/audio/resonance_audio/worker.py), `run`.

**3. How do two languages agree on the data?**
Pydantic models describe it, FastAPI turns them into an OpenAPI schema, and TypeScript types are generated from that. CI fails when the saved types differ. See [`scripts/contract.mjs`](../scripts/contract.mjs) and [`audio-api.ts`](../packages/shared/src/audio-api.ts).

**4. How does everything run without any cloud account?**
Each service has a local and an online version behind the same functions. `DATABASE_URL` decides which is used. The cost: only the online database has been tried, on the live showcase. See [`storage.ts`](../apps/web/server/storage.ts), [`db.ts`](../apps/web/server/db.ts) and [`mail.ts`](../apps/web/server/mail.ts).

### Sound

**5. How is the tempo found?**
A curve of how strongly sounds begin is compared with itself after each possible delay. A true beat also repeats after two, three and four beats, so a candidate has to do well at all of them. See [`analyse.py`](../services/audio/resonance_audio/analyse.py), `_rhythm`. It can still count at half or double speed, as people do.

**6. A minor and C major have the same notes. How are they told apart?**
By which notes the bass holds, and by where the music starts and ends. When the two best answers are close, the label says "Key unclear". See `_key` in the same file.

**7. How are sections found?**
Every half second is compared with every other, which gives a self-similarity matrix. Along its diagonal, a checkerboard pattern finds the points where one block ends and another begins. Sections are then grouped by likeness. See `_boundaries` and `_structure`.

**8. How do you test something like this without labelled songs?**
With music made in code, where tempo, notes and sections are known. It says nothing certain about real recordings, and the README says so. See [`test_analysis.py`](../services/audio/tests/test_analysis.py).

### Form

**9. How do you make sure that a song always gives the same form?**
No clock and no `Math.random`: small free choices come from a generator seeded with the file's hash, and values are rounded at the edges. Tests hash every buffer and compare. See [`maths.ts`](../packages/form/src/maths.ts), `random`, and [`suite.ts`](../packages/form/test/suite.ts).

**10. What does a property test check here that an example cannot?**
fast-check makes up analyses, such as one with no beats or with silence, and every mesh must be finite, inside its bounds and under its triangle limit. See [`suite.ts`](../packages/form/test/suite.ts).

**11. Why does the form package not import Three.js?**
It then runs in a Web Worker, on the server for pictures, and in tests, without a browser. It returns plain typed arrays. See [`types.ts`](../packages/form/src/types.ts) and [`form.worker.ts`](../apps/web/lib/form.worker.ts).

**12. How does the ribbon turn without spinning around itself?**
Its frame is carried along the line: at each step, the part of the "outward" direction that points along the line is removed. Twist is then added on purpose, from tension. See [`ribbon.ts`](../packages/form/src/ribbon.ts), `buildLine`.

### Picture

**13. Why is the audio clock the only clock?**
Two clocks drift apart. Drawing asks the player where the sound is and never counts time itself, so a slow frame is late once and not for ever. See [`player.ts`](../apps/web/lib/player.ts), `time`, and the 10-minute measurement in [`BENCHMARKS.md`](BENCHMARKS.md).

**14. How does live sound reach the picture without locks?**
An audio worklet writes readings into a ring of shared memory and then raises a counter. The frame loop reads the counter and keeps a distance from the writer. Without shared memory, the same readings come as messages. See [`ring.ts`](../apps/web/lib/ring.ts).

**15. Why is the glass drawn twice?**
Three.js transmission cannot show one glass object through another. The inner walls are drawn first as an ordinary surface, and the outer layer bends that picture. See [`materials.ts`](../apps/web/lib/materials.ts), `glass`.

**16. Why is no React state set in the frame loop?**
React would compare the tree 60 times a second. Values are written into shader uniforms and objects instead, and a frame is only asked for while something moves. See [`live.ts`](../apps/web/lib/live.ts) and [`scene.tsx`](../apps/web/components/scene.tsx).

**17. How does the quality fit the computer?**
It starts at Medium, or Low on phones, and times one frame. While running, 90 frames at a time are watched. If over 40% are too slow, it goes one step down. It never goes up, because the screen's refresh rate hides spare time. See [`tiers.ts`](../apps/web/lib/tiers.ts).

**18. How can 1,000 sculptures be drawn at 60 frames a second?**
The floor is divided into squares, loaded as the visitor comes near. Each square is one mesh of very simple forms. Only the closest few are swapped for their full forms. See [`world.ts`](../apps/web/lib/gallery/world.ts) and [`tile-mesh.ts`](../apps/web/lib/gallery/tile-mesh.ts).

### Server

**19. Two workers ask for a job at the same moment. Why do they not get the same one?**
`for update skip locked`: the first locks the row, and the second skips it and takes the next. See [`jobs.ts`](../apps/web/server/jobs.ts), `claim`.

**20. A worker is slow, loses its job, and then finishes after all. What happens?**
Every claim has its own attempt id. A result counts only from the attempt that holds the job, checked under a lock, so the late one is refused. See `held` and `finish` in the same file, and [`jobs.test.ts`](../apps/web/test/server/jobs.test.ts).

**21. How do you stop one person's 20 uploads from blocking everyone?**
Next is the person whose last job started longest ago, not the oldest job. See the `order by` in `claim`.

**22. How is a private piece kept private everywhere?**
One condition for opening and one for lists, `visibleTo` and `listed`, used by every query. A private piece answers "not found", because "forbidden" would confirm that it exists. Tests try each route as a stranger, a member and an admin. See [`sculptures.ts`](../apps/web/server/sculptures.ts) and [`access.test.ts`](../apps/web/test/server/access.test.ts).

**23. How do you make sure that nobody forgets a permission check in a new route?**
All routes are made by `route()`, which needs `who`. Leaving it out does not compile. See [`http.ts`](../apps/web/server/http.ts).

### Together

**24. How do two browsers play in time?**
The room says "position X at the moment T" in its own time. Each browser estimates that time from several questions and trusts the fastest answers. Small differences change the speed by up to 3%, larger ones jump. See [`clock.ts`](../apps/web/lib/together/clock.ts) and [`steer.ts`](../apps/web/lib/together/steer.ts).

**25. Why a Durable Object for each room, and what if the host leaves?**
It is one small program with one copy in the world, so there is no argument about who is host or what plays. Control goes to whoever has been there longest, after 8 seconds in case it was a reload. The rules are pure functions, tested with random events. See [`state.ts`](../apps/rooms/src/state.ts) and [`state.test.ts`](../apps/rooms/test/state.test.ts).
