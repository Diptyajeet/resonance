import { z } from 'zod';
import { analysisShape } from '@/server/analysis';
import { Refusal, route } from '@/server/http';
import { beat, fail, finish, reuse } from '@/server/jobs';

const attemptId = z.string().min(1).max(40);
const fact = z.string().max(40).optional();

/** Everything a worker can say about a job it holds. */
const report = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('beat'),
    attemptId,
    stage: z.string().max(20),
    progress: z.number().min(0).max(1),
    facts: z.object({ tempo: fact, key: fact }).optional(),
  }),
  z.object({
    kind: z.literal('identify'),
    attemptId,
    sha256: z.string().regex(/^[0-9a-f]{64}$/),
    version: z.int().positive(),
  }),
  z.object({ kind: z.literal('finish'), attemptId, analysis: analysisShape }),
  z.object({
    kind: z.literal('fail'),
    attemptId,
    fault: z.enum(['file', 'service']),
    error: z.string().max(500),
  }),
]);

export const POST = route({ who: 'worker', body: report }, async ({ db, params, body }) => {
  const id = params.id!;
  let ok: boolean;
  if (body.kind === 'beat') {
    const { stage, progress, facts } = body;
    ok = await beat(db, id, body.attemptId, { stage, progress, facts });
  } else if (body.kind === 'identify') {
    const answer = await reuse(db, id, body.attemptId, body.sha256, body.version);
    if (answer !== 'lost') return { reused: answer === 'reused' };
    ok = false;
  } else if (body.kind === 'finish') {
    ok = await finish(db, id, body.attemptId, body.analysis);
  } else ok = await fail(db, id, body.attemptId, body.fault, body.error);
  if (!ok) throw new Refusal(409, 'Another worker has this job now.');
  return { ok };
});
