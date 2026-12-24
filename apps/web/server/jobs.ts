import 'server-only';
import { chooseFamily } from '@resonance/form';
import type { Analysis } from '@resonance/shared';
import { and, eq, inArray, lt, sql } from 'drizzle-orm';
import { newId, type Db } from './db';
import { notify } from './notifications';
import { analysis, job, jobAttempt, sculpture, track } from './schema';

/** A worker that stays silent this long has lost the job. It reports three times as often. */
export const leaseSeconds = () => Number(process.env.JOB_LEASE_SECONDS || 30);
export const MOST_ATTEMPTS = 4;
/** 10, 30, then 90 seconds. */
const retryDelay = (attempts: number) => 10 * 3 ** (attempts - 1);
const soon = (seconds: number) => sql`now() + ${seconds} * interval '1 second'`;

export async function enqueue(db: Db, ownerId: string, trackId: string): Promise<string> {
  const id = newId();
  await db.insert(job).values({ id, ownerId, trackId });
  return id;
}

export interface Claim {
  jobId: string;
  attemptId: string;
  storageKey: string;
  type: string;
}

/** Hands the next job to a worker. Safe with any number of workers asking at once. */
export function claim(db: Db, worker: string): Promise<Claim | null> {
  return db.transaction(async (tx) => {
    // Jobs whose worker went silent go back in the queue, or to the dead letters.
    const lost = await tx
      .update(job)
      .set({
        state: sql`case when ${job.attempts} >= ${MOST_ATTEMPTS} then 'dead' else 'queued' end`,
        error: 'The worker stopped answering.',
        runAt: sql`now()`,
      })
      .where(and(eq(job.state, 'running'), lt(job.leaseUntil, sql`now()`)))
      .returning({ attemptId: job.attemptId });
    if (lost.length) {
      await tx
        .update(jobAttempt)
        .set({ outcome: 'lost', endedAt: sql`now()` })
        .where(
          inArray(
            jobAttempt.id,
            lost.map((row) => row.attemptId!),
          ),
        );
    }

    // The person who has waited longest since their last turn goes first, so many uploads from
    // one person take turns with everyone else's. Rows another worker is claiming are skipped.
    const { rows } = await tx.execute<{ id: string; track_id: string }>(sql`
      select waiting.id, waiting.track_id
      from ${job} as waiting
      where waiting.state = 'queued' and waiting.run_at <= now()
      order by
        (select max(other.started_at) from ${job} as other
          where other.owner_id = waiting.owner_id) asc nulls first,
        waiting.created_at, waiting.id
      limit 1
      for update of waiting skip locked`);
    const next = rows[0];
    if (!next) return null;

    const attemptId = newId();
    await tx
      .update(job)
      .set({
        state: 'running',
        attempts: sql`${job.attempts} + 1`,
        attemptId,
        leaseUntil: soon(leaseSeconds()),
        startedAt: sql`clock_timestamp()`,
        stage: 'fetch',
        progress: 0,
        facts: {},
        error: null,
      })
      .where(eq(job.id, next.id));
    await tx.insert(jobAttempt).values({ id: attemptId, jobId: next.id, worker });
    const [file] = await tx.select().from(track).where(eq(track.id, next.track_id));
    return { jobId: next.id, attemptId, storageKey: file!.storageKey, type: file!.type! };
  });
}

/** True only for the attempt that holds the job now. */
const held = (jobId: string, attemptId: string) =>
  and(eq(job.id, jobId), eq(job.attemptId, attemptId), eq(job.state, 'running'));

export interface Beat {
  stage?: string;
  progress?: number;
  facts?: { tempo?: string; key?: string };
}

/** Keeps the lease alive and saves progress. False means the worker must stop. */
export async function beat(db: Db, jobId: string, attemptId: string, news: Beat) {
  const { facts, ...rest } = news;
  const rows = await db
    .update(job)
    .set({
      ...rest,
      ...(facts && { facts: sql`${job.facts} || ${JSON.stringify(facts)}::jsonb` }),
      leaseUntil: soon(leaseSeconds()),
    })
    .where(held(jobId, attemptId))
    .returning({ id: job.id });
  return rows.length === 1;
}

/** Ends a job with an analysis that is already saved. */
async function complete(tx: Db, jobId: string, attemptId: string, id: string, data: Analysis) {
  const [done] = await tx
    .update(job)
    .set({ state: 'done', progress: 1, leaseUntil: null })
    .where(held(jobId, attemptId))
    .returning({ trackId: job.trackId });
  if (!done) return false;
  const [piece] = await tx
    .update(sculpture)
    .set({
      analysisId: id,
      family: chooseFamily(data),
      fingerprint: data.fingerprint,
      updatedAt: sql`now()`,
    })
    .where(eq(sculpture.trackId, done.trackId))
    .returning({ id: sculpture.id, ownerId: sculpture.ownerId });
  if (piece) await notify(tx, piece.ownerId, piece.ownerId, 'ready', piece.id);
  await tx
    .update(jobAttempt)
    .set({ outcome: 'done', endedAt: sql`now()` })
    .where(eq(jobAttempt.id, attemptId));
  return true;
}

/** Locks the job for the rest of the transaction, so a result is saved once or not at all. */
async function holder(tx: Db, jobId: string, attemptId: string) {
  const [row] = await tx
    .select({ ownerId: job.ownerId })
    .from(job)
    .where(held(jobId, attemptId))
    .for('update');
  return row?.ownerId;
}

const sameFile = (ownerId: string, sha256: string, version: number) =>
  and(eq(analysis.ownerId, ownerId), eq(analysis.sha256, sha256), eq(analysis.version, version));

/** Uses an earlier analysis if this person has uploaded this file before. */
export function reuse(
  db: Db,
  jobId: string,
  attemptId: string,
  sha256: string,
  version: number,
): Promise<'reused' | 'new' | 'lost'> {
  return db.transaction(async (tx) => {
    const ownerId = await holder(tx as Db, jobId, attemptId);
    if (!ownerId) return 'lost';
    const [found] = await tx
      .select()
      .from(analysis)
      .where(sameFile(ownerId, sha256, version));
    if (!found) return 'new';
    await complete(tx as Db, jobId, attemptId, found.id, found.data);
    return 'reused';
  });
}

/** Saves a result. Only the attempt that holds the job can, and only once. */
export function finish(db: Db, jobId: string, attemptId: string, data: Analysis) {
  return db.transaction(async (tx) => {
    const ownerId = await holder(tx as Db, jobId, attemptId);
    if (!ownerId) return false;
    const { sha256 } = data.source;
    const version = data.analysisVersion;
    await tx
      .insert(analysis)
      .values({ id: newId(), ownerId, sha256, version, data })
      .onConflictDoNothing();
    const [saved] = await tx
      .select()
      .from(analysis)
      .where(sameFile(ownerId, sha256, version));
    return complete(tx as Db, jobId, attemptId, saved!.id, saved!.data);
  });
}

/** `fault` says whose problem it is. A bad file is never retried; anything else is. */
export function fail(
  db: Db,
  jobId: string,
  attemptId: string,
  fault: 'file' | 'service',
  error: string,
) {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select({ attempts: job.attempts })
      .from(job)
      .where(held(jobId, attemptId))
      .for('update');
    if (!row) return false;
    const state = fault === 'file' ? 'failed' : row.attempts >= MOST_ATTEMPTS ? 'dead' : 'queued';
    await tx
      .update(job)
      .set({ state, error, leaseUntil: null, runAt: soon(retryDelay(row.attempts)) })
      .where(eq(job.id, jobId));
    await tx
      .update(jobAttempt)
      .set({ outcome: fault === 'file' ? 'failed' : 'retry', endedAt: sql`now()`, error })
      .where(eq(jobAttempt.id, attemptId));
    return true;
  });
}

/** Gives a dead job a fresh start. */
export async function revive(db: Db, jobId: string) {
  const rows = await db
    .update(job)
    .set({ state: 'queued', attempts: 0, runAt: sql`now()`, error: null })
    .where(and(eq(job.id, jobId), eq(job.state, 'dead')))
    .returning({ id: job.id });
  return rows.length === 1;
}
