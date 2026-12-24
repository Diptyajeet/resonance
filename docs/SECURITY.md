# Security

## What could go wrong, and what prevents it

| Threat | Protection | Where |
|---|---|---|
| Someone opens a private piece | One rule for every page, route and list, also for search, similar pieces, the gallery, collections and news. Private and missing look the same | `server/sculptures.ts` |
| Another website shows a page in a hidden frame | Only `/embed` may be framed. It has no account and nothing to press but play and a link | `proxy.ts` |
| A private piece is heard in a listening room | A room gets only what a stranger may open, also from its owner. When a piece is hidden, the rooms that have it are told at once | `server/rooms.ts`, `server/withdraw.ts` |
| Someone enters a room without the site, or from another page | Signed ticket for one room, two minutes long, and a check of the `Origin` header. The ticket is in no address, so in no log of addresses | `apps/rooms/src/index.ts` |
| A guest takes over a room, or floods it | Only the host's commands count. Messages over 2,000 characters or 12 a second end the connection. 30 people and 3 tabs each at most | `apps/rooms/src` |
| Hurtful comments | The writer and the owner of the piece can delete them, anyone can report them, an admin can remove them | `server/social.ts`, `server/moderation.ts` |
| A route forgets its check | Routes are made with `route()`, which does not compile without saying who may call it | `server/http.ts` |
| Another site acts for a signed-in visitor | Changes must come from our own origin, and the session cookie is `SameSite=Lax` | `server/http.ts`, Better Auth |
| Injected scripts | Only scripts with this response's nonce run | `proxy.ts` |
| A web page dressed as a song | The type is read from the bytes. Files are served with that type, `nosniff` and a policy that runs nothing | `server/storage.ts`, `api/storage` |
| Guessing or changing file links | Random names, signed links that expire | `server/storage.ts` |
| Guessing passwords, flooding | Limits on sign-in, sign-up, uploads, reports and changes, kept in the database | `server/auth.ts`, `server/http.ts` |
| Too large or endless input | 40 MB for a file, 2 MB for a request, 10 minutes of sound. Every body is checked with Zod | `server/uploads.ts`, `server/analysis.ts` |
| A false or late result from a worker | Secret token, checked shape, and only the attempt that holds the job may finish it | `api/worker`, `server/jobs.ts` |
| Copied music | Confirmation before each upload, reports, takedowns, and a closed account after three | `server/moderation.ts` |
| Music taken from the site | No download button, and exports are silent. A visitor who can hear a track can still record it | `lib/export` |
| Leaked secrets | `.env*` and `.data` are ignored by Git. Locally, secrets are made on the first start | `server/env.ts` |

Deleting an account removes its files, pieces, analyses and jobs. A failed file deletion stops the process, so nothing is left behind unseen.

## Known gaps

- A host cannot send anyone out of a room. Opening a new one is the way out
- Whoever is in a room sees the names and the internal ids of the others. An id only leads to that person's public page
- Nobody outside the project has reviewed this
- Links to sound files last an hour. One that was already given out keeps working for that time after a piece becomes private or is removed
- Decoding strangers' files relies on FFmpeg inside PyAV. The worker has no database access, but it is not in a sandbox. Run it in its own container online, and keep PyAV up to date
- Limits for visitors without an account trust `x-forwarded-for`. That is safe behind a host that sets it itself, such as Vercel, and not otherwise
- Styles may be inline, because React sets them that way
- There is no second sign-in factor
- Locally, `next start` can be reached by others in the same network
- A takedown request keeps the sender's name and address. There is no page yet to delete them
