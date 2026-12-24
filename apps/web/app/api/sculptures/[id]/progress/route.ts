import { eventStream } from '@/server/events';
import { route } from '@/server/http';
import { findOwn, jobOf } from '@/server/sculptures';

/** Live progress of one analysis. */
export const GET = route({ who: 'member' }, async ({ db, user, params, request }) => {
  const { trackId } = await findOwn(db, params.id!, user.id);
  return eventStream(
    request,
    500,
    async () => {
      const job = await jobOf(db, trackId);
      if (!job) return null; // Deleted while someone was watching.
      const { state, stage, progress, facts } = job;
      return { state, stage, progress, facts, error: state === 'failed' ? job.error : null };
    },
    ({ state }) => state !== 'queued' && state !== 'running',
  );
});
