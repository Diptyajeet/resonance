import { route } from '@/server/http';
import { findOwn, jobOf } from '@/server/sculptures';

const LOOK_EVERY = 500;
/** Hosts end long requests. The browser reconnects by itself. */
const LONGEST = 4 * 60 * 1000;

/**
 * Live progress as server-sent events. Each event is the whole state, so a browser that
 * reconnects has missed nothing.
 */
export const GET = route({ who: 'member' }, async ({ db, user, params, request }) => {
  const { trackId } = await findOwn(db, params.id!, user.id);
  const text = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const ends = Date.now() + LONGEST;
      let last = '';
      let spoke = Date.now();
      try {
        while (!request.signal.aborted && Date.now() < ends) {
          const job = await jobOf(db, trackId);
          if (!job) break; // Deleted while someone was watching.
          const { state, stage, progress, facts } = job;
          const error = state === 'failed' ? job.error : null;
          const news = JSON.stringify({ state, stage, progress, facts, error });
          if (news !== last) controller.enqueue(text.encode(`data: ${news}\n\n`));
          else if (Date.now() - spoke > 15_000) controller.enqueue(text.encode(': still here\n\n'));
          if (news !== last || Date.now() - spoke > 15_000) spoke = Date.now();
          last = news;
          if (state !== 'queued' && state !== 'running') break;
          await new Promise((done) => setTimeout(done, LOOK_EVERY));
        }
        controller.close();
      } catch {
        // The browser left between the check and the write.
      }
    },
  });
  return new Response(stream, {
    headers: { 'content-type': 'text/event-stream', 'cache-control': 'no-store' },
  });
});
