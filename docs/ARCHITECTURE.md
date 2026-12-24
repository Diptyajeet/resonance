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
| `apps/rooms` | Listening rooms, on Cloudflare Durable Objects. Locally, Wrangler runs them |

The sound and analyses of the seed works are files in `apps/web/public/tracks`. `server/seed.ts` adds a row for each to the database. Visitors' pieces live in the database and in storage.

## From a file to a sculpture

```text
browser --parts--> storage <----------- file ----------- worker (Python)
   |                                                        |
   +--start, finish--> web app <--claim, beat, finish-------+
                          |
                       Postgres
```

This is one action followed through every layer: someone presses "Grow a sculpture".

1. **Form.** `components/create-form.tsx` sends name and size to `/api/uploads`, after the visitor confirmed the rights
2. **Gate.** `server/http.ts` checks who is asking, from which site, how often and with what. `server/uploads.ts` checks the account's limits and makes a random storage name
3. **Storage.** `lib/upload.ts` gets one signed link for each 5 MB and sends the parts straight to storage. After a lost connection it goes on with the missing ones
4. **Arrival.** `finishUpload` joins the parts and reads size and type from the bytes. In one transaction it saves the piece, private, and a job
5. **Queue.** A worker asks `/api/worker/claim`. `server/jobs.ts` gives it one job that nobody else can get, for 30 seconds at a time
6. **Measuring.** `worker.py` fetches the file. If this person has uploaded it before, the old result is used. Otherwise `analyse.py` measures rhythm, harmony, timbre and sections, and reports progress
7. **News.** The owner's browser hears each step through server-sent events (`/api/sculptures/[id]/progress`)
8. **Result.** `finish` accepts it only from the attempt that holds the job, then chooses a family and stores the fingerprint
9. **Form.** `lib/load-form.ts` starts a Web Worker, which loads the analysis and builds the mesh with `packages/form`
10. **Picture.** `components/scene.tsx` puts it on the graphics card. It grows in three stages from what each step of the analysis found (`lib/growth.ts`)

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

## A listening room

```text
browser --"may I come in?"--> web app --signed ticket--> browser
browser <==== WebSocket: state, clock, pulses ====> room (one Durable Object)
web app --"this piece is private now"--> room
```

1. The web app checks the room and the piece as a stranger would see them, and signs a ticket that lasts two minutes. `packages/shared/src/tickets.ts` is used by both sides
2. `apps/rooms/src/index.ts` checks the ticket and the page it comes from. Only then does it wake the room
3. `listening-room.ts` holds the connections. The rules are in `state.ts`, without any network, so that they can be tested with random events
4. The room says what plays as "position `at` at the moment `since`", in its own time. That stays true without further messages

In the browser, `lib/together`:

| File | Does |
|---|---|
| `connection.ts` | Enters, listens, and comes back after a lost connection. The music goes on meanwhile |
| `clock.ts` | Asks the room for its time, 8 times quickly and then every 4 seconds. The middle of the five fastest answers counts |
| `room-player.ts` | A `Player` whose buttons ask the room. It compares what is heard with what the room plays, 20 times a second |
| `steer.ts` | Decides between nothing, a slightly different speed, and a jump |

**Privacy:** the web app notes which pieces a room was given (`room_piece`) before it checks them. When a piece becomes private, is removed or deleted, it tells those rooms, and the music stops there. Tickets from before that moment are refused. If the room service does not answer, the daily tidying tries again.

**Control** belongs to whoever opened the room. When the host leaves, it goes to the person who has been there longest. A room that stays empty for an hour forgets everything, and its link ends after 30 days.

## One clock

`lib/player.ts` owns the time. It reads the audio element's position and takes away the delay before sound reaches the ears. Everything drawn asks the player. Nothing counts its own time, so nothing can drift.

- **Slow movement** (turning, the travelling light) comes from the saved analysis and the clock
- **Fast movement** (swelling, brightness) comes from an audio worklet, `public/audio/meter.worklet.js`, about 170 times a second

Readings carry the audio clock's time. The frame loop picks the newest one that has already been heard. They travel through shared memory, or as messages if the browser refuses to share. Shared memory needs the two headers in `next.config.ts`. They also mean that any file from another site must allow being embedded.

## A frame

1. `lib/motion.ts` reads the player and works out light, swell and angle
2. The values go into a few numbers shared by all materials of the piece (`lib/live.ts`). No React state changes
3. The view asks for another frame only while something moves

## Saving a form

`lib/export` makes all files in the browser. `darkroom.ts` builds the room once more, out of sight and on High, and `picture.ts` and `film.ts` take it from there. `model.ts` writes the mesh with its colours and, for each point, its moment in the track. Only the maker sees the buttons, and everyone on the works that come with the site. There is no way to save the sound.

## When something fails

| Problem | Result |
|---|---|
| No WebGPU | WebGL 2 |
| No 3D at all, or "Still picture" chosen | A still picture. Playing, moving through the track and the labels still work |
| Graphics context lost | Starts again once, then the still picture |
| Frames too slow | One tier down |
| Connection to a room lost | The music goes on by the last known state while the browser tries again, less and less often |
| The browser refuses the sound | A button to turn it on. The others are not disturbed |
| No connection | A page of our own says so and offers to try again. `public/sw.js` keeps it ready and stores nothing else |
| Room service missing | No "Listen together" button. Everything else works |
| No sound meter | Music and planned movement go on without live swelling |
