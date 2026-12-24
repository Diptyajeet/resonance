import { eq, sql } from 'drizzle-orm';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Db } from '@/server/db';
import { beat, claim, fail, finish, MOST_ATTEMPTS, reuse, revive } from '@/server/jobs';
import { analysis, job, jobAttempt, sculpture } from '@/server/schema';
import { openPostgres, person, sampleAnalysis, withServer, waitingTrack } from './setup';

const loseLease = (db: Db, id: string) =>
  db
    .update(job)
    .set({ leaseUntil: sql`now() - interval '1 second'` })
    .where(eq(job.id, id));
const beDue = (db: Db, id: string) =>
  db
    .update(job)
    .set({ runAt: sql`now()` })
    .where(eq(job.id, id));
const stateOf = async (db: Db, id: string) =>
  (await db.select().from(job).where(eq(job.id, id)))[0]!;

describe('queue', () => {
  const server = withServer();
  afterEach(() => server.db.delete(job));

  it('gives a job to one worker and saves its result', async () => {
    const { db } = server;
    const { jobId, sculptureId } = await waitingTrack(db, await person(db));
    const mine = (await claim(db, 'one'))!;
    expect(mine.jobId).toBe(jobId);
    expect(await claim(db, 'two')).toBeNull();
    expect(await finish(db, jobId, mine.attemptId, sampleAnalysis())).toBe(true);
    const [piece] = await db.select().from(sculpture).where(eq(sculpture.id, sculptureId));
    expect(piece!.analysisId).not.toBeNull();
    expect(piece!.family).toBe('bloom');
  });

  it('continues with another worker when the first one dies, and refuses the late result', async () => {
    const { db } = server;
    const { jobId } = await waitingTrack(db, await person(db));
    const first = (await claim(db, 'dies'))!;
    await beat(db, jobId, first.attemptId, { stage: 'measure', progress: 0.5 });
    await loseLease(db, jobId);
    const second = (await claim(db, 'lives'))!;
    expect(second.jobId).toBe(jobId);
    expect(await beat(db, jobId, first.attemptId, {})).toBe(false);
    expect(await finish(db, jobId, first.attemptId, sampleAnalysis())).toBe(false);
    expect(await finish(db, jobId, second.attemptId, sampleAnalysis())).toBe(true);
    const attempts = await db.select().from(jobAttempt).where(eq(jobAttempt.jobId, jobId));
    expect(attempts.map((attempt) => attempt.outcome).sort()).toEqual(['done', 'lost']);
  });

  it('finishes at most once, however often the result is delivered', async () => {
    const { db } = server;
    const { jobId } = await waitingTrack(db, await person(db));
    const { attemptId } = (await claim(db, 'one'))!;
    const answers = await Promise.all(
      Array.from({ length: 5 }, () => finish(db, jobId, attemptId, sampleAnalysis())),
    );
    expect(answers.filter(Boolean)).toHaveLength(1);
  });

  it('waits longer after each failure, then stops and waits for an admin', async () => {
    const { db } = server;
    const { jobId } = await waitingTrack(db, await person(db));
    const waits: number[] = [];
    for (let i = 0; i < MOST_ATTEMPTS; i++) {
      const { attemptId } = (await claim(db, 'unlucky'))!;
      await fail(db, jobId, attemptId, 'service', 'No memory');
      const { state, runAt } = await stateOf(db, jobId);
      if (state === 'queued') waits.push(Math.round((runAt.getTime() - Date.now()) / 1000));
      expect(await claim(db, 'too early')).toBeNull();
      await beDue(db, jobId);
    }
    expect(waits).toEqual([10, 30, 90]);
    expect((await stateOf(db, jobId)).state).toBe('dead');
    expect(await revive(db, jobId)).toBe(true);
    expect(await claim(db, 'again')).not.toBeNull();
  });

  it('gives up on a job that kills every worker', async () => {
    const { db } = server;
    const { jobId } = await waitingTrack(db, await person(db));
    for (let i = 0; i < MOST_ATTEMPTS; i++) {
      expect(await claim(db, 'dies')).not.toBeNull();
      await loseLease(db, jobId);
    }
    expect(await claim(db, 'next')).toBeNull();
    expect((await stateOf(db, jobId)).state).toBe('dead');
  });

  it('never retries a file that is broken', async () => {
    const { db } = server;
    const { jobId } = await waitingTrack(db, await person(db));
    const { attemptId } = (await claim(db, 'one'))!;
    await fail(db, jobId, attemptId, 'file', 'The track is silent.');
    await beDue(db, jobId);
    expect(await claim(db, 'one')).toBeNull();
    expect((await stateOf(db, jobId)).state).toBe('failed');
  });

  it('lets people take turns, so 20 uploads do not block one', async () => {
    const { db } = server;
    const [busy, other] = [await person(db), await person(db)];
    for (let i = 0; i < 20; i++) await waitingTrack(db, busy);
    const theirs = await waitingTrack(db, other);
    await claim(db, 'worker');
    expect((await claim(db, 'worker'))!.jobId).toBe(theirs.jobId);
  });

  it('reuses the analysis of the same file, but only for the same person', async () => {
    const { db } = server;
    const [me, other] = [await person(db), await person(db)];
    const data = sampleAnalysis('b'.repeat(64));
    const { sha256 } = data.source;
    const next = async (ownerId: string) => {
      const ids = await waitingTrack(db, ownerId);
      const { attemptId } = (await claim(db, 'one'))!;
      return { ...ids, attemptId };
    };
    const first = await next(me);
    expect(await reuse(db, first.jobId, first.attemptId, sha256, data.analysisVersion)).toBe('new');
    await finish(db, first.jobId, first.attemptId, data);
    const again = await next(me);
    expect(await reuse(db, again.jobId, again.attemptId, sha256, data.analysisVersion)).toBe(
      'reused',
    );
    const stranger = await next(other);
    expect(await reuse(db, stranger.jobId, stranger.attemptId, sha256, data.analysisVersion)).toBe(
      'new',
    );
    const saved = await db.select().from(analysis).where(eq(analysis.sha256, sha256));
    expect(saved).toHaveLength(1);
  });
});

const url = process.env.TEST_DATABASE_URL;

/** One local connection cannot show a race. These need a real Postgres, as in CI. */
describe.skipIf(!url)('queue with many connections', () => {
  let db: Db;
  beforeAll(async () => {
    db = await openPostgres(url!);
  });
  beforeEach(() => db.delete(job));

  it('hands out every job exactly once to ten workers that ask at the same time', async () => {
    const people = await Promise.all(Array.from({ length: 5 }, () => person(db)));
    const wanted: string[] = [];
    for (let i = 0; i < 60; i++) wanted.push((await waitingTrack(db, people[i % 5]!)).jobId);
    const taken: string[] = [];
    await Promise.all(
      Array.from({ length: 10 }, async (_, worker) => {
        for (;;) {
          const mine = await claim(db, String(worker));
          if (!mine) {
            // Another worker may hold the lock on the only row this one looked at.
            const [left] = await db
              .select({ id: job.id })
              .from(job)
              .where(eq(job.state, 'queued'))
              .limit(1);
            if (!left) return;
            continue;
          }
          taken.push(mine.jobId);
          await finish(db, mine.jobId, mine.attemptId, sampleAnalysis());
        }
      }),
    );
    expect(taken.sort()).toEqual(wanted.sort());
  });

  it('saves one result when it is delivered ten times at once', async () => {
    const { jobId } = await waitingTrack(db, await person(db));
    const { attemptId } = (await claim(db, 'one'))!;
    const answers = await Promise.all(
      Array.from({ length: 10 }, () => finish(db, jobId, attemptId, sampleAnalysis())),
    );
    expect(answers.filter(Boolean)).toHaveLength(1);
  });

  it('gives an expired job to one of ten workers', async () => {
    const { jobId } = await waitingTrack(db, await person(db));
    await claim(db, 'dies');
    await loseLease(db, jobId);
    const answers = await Promise.all(Array.from({ length: 10 }, (_, i) => claim(db, String(i))));
    // The others may have looked before the job was back in the queue, but none got a copy.
    expect(answers.filter(Boolean).length).toBeLessThanOrEqual(1);
    expect((await stateOf(db, jobId)).attempts).toBeLessThanOrEqual(2);
  });
});
