# Progress

## Done: M6, release

Built on branch `m6-release`.

- "Save the form": a 3840x2160 picture, a silent 10 second video of one turn, or a GLB file
- Storage use on the admin page
- First press answered at once, nothing drawn while the piece is out of sight or the tab hidden
- A page for a lost connection, and one for a broken site
- Tests of every page with axe, of the journey by keyboard, and of the look of each family
- `STUDY_GUIDE.md`, the other documents, and the recording (`pnpm demo`)

| Checklist of the brief | State |
|---|---|
| Fresh clone runs with the README commands on Windows | Yes, on 24 December 2026, in a folder with a space in its name. From `pnpm dev` through sign-up, upload, playing, a room and the gallery, without browser errors. The tools and downloaded packages were already on the computer |
| All tests pass locally and in CI, no console errors | Yes. One browser test needs a graphics card and is skipped in CI. Without one, the keyboard and room tests use the still picture, and the export test checks the refusal instead of a video |
| Main journey on all four tiers | Done by script, every picture looked at. No console errors. `visual-log/m6/tiers.png` |
| Three rounds for every main view | Below and in the earlier milestones |
| Reduced motion, keyboard, phone width, slow network, offline | `e2e/everyone.spec.ts` and the other browser tests, `pnpm bench:pages`, pictures at 390x844 |
| README numbers from `BENCHMARKS.md` | Checked |
| Memory shows no steady growth | **Not clearly met.** See `BENCHMARKS.md` |

| Round | Weakest points | Change |
|---|---|---|
| 1 | Video made two turns and did not loop, "Delete" far below the settings, "Account" cut off on phones, the site's own tracks counted as storage | One exact turn, closer columns, tighter menu, only people's files counted |
| 2 | On wide screens, the text under a piece did not line up with the text on it | One left edge |
| 3 | None serious | |

Pictures are in `docs/visual-log/m6`.

## Done: M5, listening rooms

Built on branch `m5-rooms`.

- "Listen together" on every shared piece opens a room. Friends come in with the link, with or without an account
- Everyone hears the same moment. The host plays, pauses, moves and changes the piece, and can give control away
- People are small lights around the piece, and a list beside it. Anyone can send a pulse
- When the host leaves, control passes to whoever has been there longest
- A lost connection comes back by itself while the music goes on
- Private pieces cannot enter a room, and leave it at once when they are hidden

Done when:

| Requirement | Shown by |
|---|---|
| Two browsers stay in time, with measured drift | `pnpm bench:rooms`: 1 to 6 ms median, 9 ms at the 95th percentile, no build-up. See `BENCHMARKS.md` |
| Private tracks never appear in rooms | `apps/web/test/server/rooms.test.ts`, `apps/rooms/test/service.test.ts`, and `e2e/rooms.spec.ts` with a real piece in a real room |

| Round | Weakest points | Change |
|---|---|---|
| 1 | Lights in front looked like handles on the time line, pulses like blurry coins, list cut off on phones, two people called "Guest" | Lights beside and behind only, softer glow, fading end of the list, numbers for guests |
| 2 | Pulses too large, glow cut by the floor, outer lights off the screen on phones | Smaller, higher, closer |
| 3 | Grains in the floor under each light | The floor mirrors only the glow |

Pictures are in `docs/visual-log/m5`.

## Done: M4, the gallery

Built on branch `m4-gallery`.

- `/gallery`: all public pieces on one dark floor, related music close together, reached by mouse, touch or keyboard
- `/works`: the same pieces as a list with search, family, order and pages. The gallery shows it when 3D is off
- Similar pieces, with the traits they share
- Likes, follows, collections, comments pinned to a moment, and live news
- `/u/[id]`, `/c/[id]`, `/news`, and one shared page for every piece
- `/embed/[id]`: a player for other websites
- Pictures of uploaded pieces, so they too can be seen without 3D

Done when:

| Requirement | Shown by |
|---|---|
| 1,000 generated sculptures explored within the frame rate target | `pnpm bench:gallery`: 60 frames a second on Medium, 87 draw calls at most. A few single frames are missed. See `BENCHMARKS.md`, also for one slow run |
| Private tracks never appear in search, similarity or embeds | `test/server/access.test.ts`, `gallery.test.ts` and `social.test.ts`, and `e2e/journey.spec.ts` for embeds |

| Round | Weakest points | Change |
|---|---|---|
| 1 and 2 | Floor plan too loose, camera too high, pools of light too hard | Closer together, lower view, softer pools |
| 3 | Labels over the page text, a dark piece in front of the one in focus | Labels keep away from the text, pieces in front are not lit |
| 4 | Dark pieces in front still covered the floor, labels cut at the edges, a frame around the embedded picture | They dissolve, labels stay inside, the picture fades out |
| 5 | A ring close by showed its simple outline | More pieces in full form: 6 on Medium instead of 4 |

Pictures are in `docs/visual-log/m4`.

## Done: M3, the backend

Built on branch `m3-backend`.

- Accounts with confirmed addresses, password reset, data export and deletion
- Uploads in parts that go on after a lost connection, recording in the browser, file type checked from the bytes
- Queue with leases, retries, turns between people, and a list of jobs that gave up
- Live progress, then growth in three stages from the real measurements
- Studio, private, unlisted and public pieces, reports, takedowns with strikes, a first admin page
- Pages: `/create`, `/studio`, `/studio/[id]`, `/s/[id]`, `/account`, `/takedown`, `/admin` and sign-in

Done when:

| Requirement | Shown by |
|---|---|
| Killing the worker during a job loses nothing | `test/server/worker-death.test.ts` kills a real worker while it measures. A second one finishes, with one result |
| Private tracks stay private | `test/server/access.test.ts` tries every route as a stranger, another member and an admin, and 60 random states |

The race tests ran on 24 December 2026 against a real Postgres on this computer, with ten workers at once.

| Round | Weakest points | Change |
|---|---|---|
| 1 | First stage of growth over before the 3D view was ready, Studio columns out of order, file names as titles | Growth waits for the view, fixed columns, readable titles |
| 2 | Player and facts competed with the growth | They appear when it has finished |
| 3 | None that hold up the milestone | |

Pictures are in `docs/visual-log/m3`.

## Done: M2, the instrument

- 24 original tracks, made in code, encoded and analysed
- Four families: Ribbon in glass, Bloom in ink, Monolith in stone, Swarm in metal. Each track is given the one that suits it
- Playing, dragging along the form or the time line, turning the piece, "Read the form"
- Tiers: automatic, High, Medium, Low, Still picture. The choice is saved
- Pages: `/`, `/works`, `/works/[slug]`, `/families`
- Sync with the sound is measured over 10 minutes. See `BENCHMARKS.md`

Critique by round. Pictures are in `docs/visual-log/m2`:

| Round | Weakest points | Change |
|---|---|---|
| 1 | Monolith like corrugated card, bloom like white plastic, swarm thin and off its foot, entrance no longer a ribbon | A groove for every four beats, darker lacquer and stone, larger blades, centred foot, new family scores |
| 2 | Stone still ribbed, petal tips cut flat, burnt highlights | Coarser chips, pointed tips, duller metal |
| 3 | Swell turned blades into fish, light on stone too weak, labels covered the piece on phones | Swell follows thickness, stronger light, shorter list |

## Done: M1, sound to form

Analysis, the glass ribbon and the style frame, which the owner approved. Pictures are in `docs/visual-log/m1`.

## To go on

All six milestones of the brief are built. What is left needs the owner: see `OWNER_TODO.md`.

For new work, read `DECISIONS.md` and `ARCHITECTURE.md` first. Every new list must use `listed` or `visibleTo` in `server/sculptures.ts`, and needs a case in `test/server/access.test.ts`. Whatever hides a piece must also call `withdrawFromRooms`.

To work with a full gallery, fill an empty folder with `pnpm --filter @resonance/web fill:gallery` and start the app with the same `DATA_DIR`.

## Known problems

- Rooms were tried with two browsers on one computer only: no two devices, no internet between them, no Bluetooth speakers. The room service has never run on Cloudflare itself
- A host cannot send anyone out of a room
- Online, only the showcase runs: https://resonance-sculptures.vercel.app, with `ACCOUNTS=off`, on Vercel with a free Neon database in Singapore. Uploads, email, rooms and the audio worker have never run online
- Vercel publishes every push to `main`, but does not change the database. After a new migration, run `db:migrate` by hand, see `OWNER_TODO.md`
- Phones, Safari, Firefox and graphics cards of their own are untested
- Accuracy on real recordings is unknown
- Section joins are sometimes wrong. Cathedral Tide and Night Ferry get more sections than were composed, Basalt fewer
- On a phone, the four pieces on `/families` are small
- R2, Resend and a hosted Postgres have never been tried. Only their local versions have
- The gallery on High was not measured
- Pictures of uploaded pieces are drawn on the first request, about one second each
- A collection has no order of its own, and a comment cannot be edited
- The first start after installing can take most of a minute before the worker accepts tracks, because Python loads its libraries
- Graphics memory rises slowly over many views, and page elements with it. See `BENCHMARKS.md`
- The look tests compare the four families, not the gallery
- Someone who asks for a takedown without an account has no page to see or remove what they wrote
- Saved videos are WebM: Edge's MP4 recorder crashes the tab
