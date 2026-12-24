import { tidy } from '@/server/gallery';
import { route } from '@/server/http';

/** Called by the host's scheduler. On your own computer, instrumentation.ts does the same. */
export const GET = route({ who: 'cron' }, ({ db }) => tidy(db));
