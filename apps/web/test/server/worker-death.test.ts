import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import * as storageRoute from '@/app/api/storage/[key]/route';
import * as claimRoute from '@/app/api/worker/claim/route';
import * as jobRoute from '@/app/api/worker/jobs/[id]/route';
import { analysis, job, jobAttempt, sculpture } from '@/server/schema';
import { finishUpload, startUpload } from '@/server/uploads';
import { storage, writeLocalPart } from '@/server/storage';
import { track } from '@/server/schema';
import { person, withServer } from './setup';

const AUDIO = join(process.cwd(), '../../services/audio');
const PYTHON = join(
  AUDIO,
  process.platform === 'win32' ? '.venv/Scripts/python.exe' : '.venv/bin/python',
);

const server = withServer();
const workers: ChildProcess[] = [];
let web: Server;

function startWorker(): ChildProcess {
  const child = spawn(PYTHON, ['-m', 'resonance_audio.worker'], {
    cwd: AUDIO,
    env: { ...process.env, WEB_URL: process.env.SITE_URL, WORKER_TOKEN: 'worker-token' },
    stdio: 'ignore',
  });
  workers.push(child);
  return child;
}

/** No goodbye: the process ends in the middle of whatever it was doing. */
function kill(child: ChildProcess) {
  if (child.exitCode !== null || !child.pid) return;
  // On Windows the Python in a virtual environment runs the real one as its child.
  if (process.platform === 'win32') {
    execFileSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  } else child.kill('SIGKILL');
}

/** The real worker routes on a real port. */
beforeAll(async () => {
  web = createServer(async (incoming, outgoing) => {
    const chunks: Buffer[] = [];
    for await (const chunk of incoming) chunks.push(chunk as Buffer);
    const { pathname } = new URL(incoming.url!, 'http://localhost');
    const request = new Request(`http://localhost${incoming.url}`, {
      method: incoming.method,
      headers: incoming.headers as Record<string, string>,
      body: incoming.method === 'GET' ? undefined : Buffer.concat(chunks),
    });
    const last = pathname.split('/').at(-1)!;
    const answer = pathname.startsWith('/api/storage/')
      ? await storageRoute.GET(request, { params: Promise.resolve({ key: last }) })
      : pathname === '/api/worker/claim'
        ? await claimRoute.POST(request, { params: Promise.resolve({}) })
        : await jobRoute.POST(request, { params: Promise.resolve({ id: last }) });
    outgoing.writeHead(answer.status, Object.fromEntries(answer.headers));
    outgoing.end(Buffer.from(await answer.arrayBuffer()));
  });
  await new Promise<void>((done) => web.listen(0, '127.0.0.1', done));
  vi.stubEnv('SITE_URL', `http://127.0.0.1:${(web.address() as AddressInfo).port}`);
  vi.stubEnv('JOB_LEASE_SECONDS', '3');
});
afterAll(() => {
  workers.forEach(kill);
  web.close();
});

it.skipIf(!existsSync(PYTHON))(
  'loses nothing when the worker is killed in the middle of a job',
  { timeout: 170_000 },
  async () => {
    const { db } = server;
    const ownerId = await person(db);
    const file = readFileSync(join(process.cwd(), 'public/tracks/slow-glass.mp3'));
    const user = { id: ownerId, createdAt: new Date() };
    const trackId = await startUpload(db, user, 'Slow Glass.mp3', file.length);
    const [row] = await db.select().from(track).where(eq(track.id, trackId));
    await writeLocalPart(row!.storageKey, 1, new Uint8Array(file));
    const id = await finishUpload(db, ownerId, trackId, ['"1"']);
    const now = async () => (await db.select().from(job).where(eq(job.trackId, trackId)))[0]!;

    const first = startWorker();
    await vi.waitUntil(async () => (await now()).stage === 'measure', {
      timeout: 80_000,
      interval: 20,
    });
    kill(first);
    expect((await now()).state).toBe('running');

    startWorker();
    await vi.waitUntil(async () => (await now()).state === 'done', {
      timeout: 80_000,
      interval: 100,
    });
    const attempts = await db
      .select()
      .from(jobAttempt)
      .where(eq(jobAttempt.jobId, (await now()).id));
    expect(attempts.map(({ outcome }) => outcome).sort()).toEqual(['done', 'lost']);
    expect(await db.select().from(analysis)).toHaveLength(1);
    const [piece] = await db.select().from(sculpture).where(eq(sculpture.id, id));
    expect(piece!.analysisId).not.toBeNull();
    // The sound itself is still there and whole.
    expect(await storage().size(row!.storageKey)).toBe(file.length);
  },
);
