import { z } from 'zod';
import { route } from '@/server/http';
import { claim, leaseSeconds } from '@/server/jobs';
import { storage } from '@/server/storage';

export const POST = route(
  { who: 'worker', body: z.object({ worker: z.string().min(1).max(100) }) },
  async ({ db, body }) => {
    const job = await claim(db, body.worker);
    if (!job) return undefined;
    const { storageKey, type, ...ids } = job;
    return { ...ids, file: await storage().readLink(storageKey, type), lease: leaseSeconds() };
  },
);
