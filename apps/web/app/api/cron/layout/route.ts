import { tidyAll } from '@/server/daily';
import { route } from '@/server/http';

/** Called by the host's scheduler. On your own computer, instrumentation.ts does the same. */
export const GET = route({ who: 'cron' }, ({ db }) => tidyAll(db));
