# Progress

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

## Next: M4, the gallery

As the brief describes: search, similar pieces, embeds. Read `DECISIONS.md` and `ARCHITECTURE.md` first. Every new list must use `listPublic` or its rule `standing` in `server/sculptures.ts`, and needs a case in `test/server/access.test.ts`.

## Known problems

- CI has never run, and the site has never been deployed
- Phones, Safari, Firefox and graphics cards of their own are untested
- Accuracy on real recordings is unknown
- Section joins are sometimes wrong. Cathedral Tide and Night Ferry get more sections than were composed, Basalt fewer
- On a phone, the four pieces on `/families` are small
- R2, Resend and a hosted Postgres have never been tried. Only their local versions have
- Uploaded pieces have no still picture for browsers without 3D
- The first start after installing can take most of a minute before the worker accepts tracks, because Python loads its libraries
- `/admin` does not show storage use yet. That is part of M6
- `STUDY_GUIDE.md` is not written yet
