# For the owner

Nothing here is needed to use Resonance on your own computer.

## See the admin page locally

Put your address in `ADMIN_EMAILS`, start the app, make an account with that address and open `/admin`. In PowerShell:

```powershell
$env:ADMIN_EMAILS = "you@example.com"; pnpm dev
```

## The live showcase

<https://resonance-sculptures.vercel.app> runs on Vercel (project `resonance`) with a free Neon database (`resonance-db`). `ACCOUNTS=off` closes sign-in, uploads, comments and rooms. Every push to `main` publishes the site again.

A new migration has to be run by hand, before the push. Copy `DATABASE_URL_UNPOOLED` from the project's settings on Vercel:

```powershell
$env:DATABASE_URL = "the address"; pnpm --filter @resonance/web db:migrate
```

To delete the site, delete the project and the database on Vercel.

## Open it to everyone

Steps 1, 2 and 5 are done for the showcase. The others have not been tried. At the end, remove `ACCOUNTS` on Vercel. Each account is yours to make. Check the current prices first: the audio worker has to run all the time, which free plans often do not allow.

1. **GitHub:** done. The code is at <https://github.com/Diptyajeet/resonance>, and `.github/workflows/ci.yml` tests every push.
2. **Postgres**, for example Neon: create a database and copy its address to `DATABASE_URL`. Then create the tables with `pnpm --filter @resonance/web db:migrate`, with `DATABASE_URL` set. This also switches on the `vector` extension, which the host has to offer. Neon does.
3. **Cloudflare R2:** create a private bucket and an access key for that bucket only. Fill in the four `R2_` variables. Browsers send files straight to it, so give the bucket this CORS rule, with your own address:

   ```json
   [
     {
       "AllowedOrigins": ["https://your-site.example"],
       "AllowedMethods": ["GET", "PUT"],
       "AllowedHeaders": ["*"],
       "ExposeHeaders": ["ETag"],
       "MaxAgeSeconds": 3600
     }
   ]
   ```

   Add a lifecycle rule that ends unfinished uploads after two days.
4. **Resend:** confirm your domain, then set `RESEND_API_KEY` and `MAIL_FROM`.
5. **Web app**, for example Vercel: import the repository, set the root directory to `apps/web` and allow files outside it. Set every variable under "Web app, online" in `.env.example`, and `ADMIN_EMAILS`. `vercel.json` tidies the gallery every night. Vercel sends `CRON_SECRET` with that request, and without it the request is refused.
6. **Audio worker**, on any host that runs a Python process all the time with 1 GB of memory: start `uv run uvicorn resonance_audio.api:app` in `services/audio`, with `WEB_URL` and `WORKER_TOKEN`. It only calls out, so it needs no public address.
7. **Listening rooms**, on Cloudflare Workers: check that your plan includes Durable Objects. In `apps/rooms`, run these one after another. The second asks for a long random text:

   ```powershell
   pnpm exec wrangler login
   ```

   ```powershell
   pnpm exec wrangler secret put ROOMS_SECRET
   ```

   ```powershell
   pnpm exec wrangler deploy --var SITE_URL:https://your-site.example
   ```

   `SITE_URL` must match the address in the browser exactly, without a slash at the end. Give the web app the same `ROOMS_SECRET`, and `ROOMS_URL` with the address that the last command printed, starting with `wss://`. Without these two, the site simply has no rooms.
8. **Check:** upload a track, publish it, open it in a private window, and press play. `main` should have `data-meter="shared"`. Then open a room, and join it from a second device in another network.

## Before strangers use it

- Read `/takedown` and decide whether it fits the law where you live. It was not written by a lawyer
- Someone has to read `/admin` regularly

## Things only you can decide or give

- A contact address for takedowns, if the law where you live asks for one

## If you can

Try the site on a phone, in Safari and Firefox, and on a computer with its own graphics card. None has been tested. Save a video in Safari: it is the only browser that would record MP4. For listening rooms, two real devices side by side are the best test: the measurements used two browsers on one computer.
