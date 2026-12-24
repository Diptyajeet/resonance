# Architecture

```text
seed track -> audio service -> analysis (JSON) -> form (worker) -> sculpture
     |                                                               ^
     +--------> player --> audio clock, live meter ------------------+
```

| Part | Does |
|---|---|
| `services/audio` | Python. Composes the seed tracks and measures any track |
| `packages/shared` | Types generated from the audio service |
| `packages/form` | Turns an analysis into meshes. No browser or graphics code |
| `apps/web` | Next.js site: pages, player, 3D view |

The sound and analyses of the seed works are files in `apps/web/public/tracks`. `server/seed.ts` adds a row for each to the database. Visitors' pieces live in the database and in storage.

## From a file to a sculpture

```text
browser --parts--> storage <----------- file ----------- worker (Python)
   |                                                        |
   +--start, finish--> web app <--claim, beat, finish-------+
                          |
                       Postgres
```

1. The browser asks to upload. It gets one signed link for each 5 MB and sends the parts straight to storage
2. When all have arrived, the web app checks size and type from the bytes and puts a job in the queue
3. A worker claims the job, reports progress a few times in each lease, and returns the analysis
4. The owner's browser follows along through server-sent events, then shows the form growing in three stages (`lib/growth.ts`)

The worker never touches the database. Everything on the server is in `apps/web/server`:

| File | Does |
|---|---|
| `http.ts` | `route()`, which every API route goes through: who, from which site, how often, with what |
| `sculptures.ts` | The one rule for who may see a piece |
| `jobs.ts` | The queue |
| `uploads.ts` | Limits, parts, and checks on arrival |
| `storage.ts`, `mail.ts`, `db.ts` | A local and an online version of each service. `DATABASE_URL` decides which |
| `moderation.ts`, `account.ts` | Takedowns and strikes, export and deletion |
| `social.ts`, `notifications.ts` | Likes, follows, comments, collections, news |
| `gallery.ts`, `layout.ts` | Where pieces stand |
| `looks.ts`, `still.ts` | Simple forms and pictures of pieces |

## The queue

A job is `queued`, `running`, `done`, `failed` (the file cannot be used) or `dead` (we gave up, and an admin can try again).

- **Claiming** takes a row with `for update skip locked`, so two workers never get the same one
- **A lease** of 30 seconds is renewed by every report. If a worker dies, the next claim puts its job back
- **Each claim has its own attempt id.** Reports with an old id are refused, so a slow worker cannot overwrite the result of the one that replaced it
- **Failures of ours** are tried again after 10, 30 and 90 seconds
- **Turns:** the person who has waited longest since their last job goes first

The local database allows one connection, so only the web app may open it.

## The gallery

1. When an analysis arrives, its 40 numbers that describe the sound are saved as a `vector`. **Similar pieces** are the closest by cosine distance. `lib/alike.ts` names the two traits they share most
2. When a piece becomes public, `settle` gives it the free place nearest to its relatives. Nobody else moves
3. Once a day, `tidy` improves the whole plan. `vercel.json` starts it online, `instrumentation.ts` locally. No piece ever stands more than 2 units from its first place
4. The floor is divided into squares. The browser asks for `/api/gallery/<x>.<y>` as the visitor comes near, and gets places, titles and simple forms of about 1 kB each
5. `lib/gallery/world.ts` turns each square into one mesh. The closest pieces are swapped for their full forms, and only the one in focus gets glass that bends light

A piece that stops being public loses its place at once. `/works` is the same collection as a searchable list.

## An embed

`/embed/[id]` is the only page that other websites may show in a frame. It never looks at the session, so it shows only what a stranger may see. It loads a picture first, and 3D and sound when someone presses play.

## One clock

`lib/player.ts` owns the time. It reads the audio element's position and takes away the delay before sound reaches the ears. Everything drawn asks the player. Nothing counts its own time, so nothing can drift.

- **Slow movement** (turning, the travelling light) comes from the saved analysis and the clock
- **Fast movement** (swelling, brightness) comes from an audio worklet, `public/audio/meter.worklet.js`, about 170 times a second

Readings carry the audio clock's time. The frame loop picks the newest one that has already been heard. They travel through shared memory, or as messages if the browser refuses to share. Shared memory needs the two headers in `next.config.ts`. They also mean that any file from another site must allow being embedded.

## A frame

1. `lib/motion.ts` reads the player and works out light, swell and angle
2. The values go into a few numbers shared by all materials of the piece (`lib/live.ts`). No React state changes
3. The view asks for another frame only while something moves

## When something fails

| Problem | Result |
|---|---|
| No WebGPU | WebGL 2 |
| No 3D at all, or "Still picture" chosen | A still picture. Playing, moving through the track and the labels still work |
| Graphics context lost | Starts again once, then the still picture |
| Frames too slow | One tier down |
| No sound meter | Music and planned movement go on without live swelling |
