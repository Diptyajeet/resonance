import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Analysis } from '@resonance/shared';
import { afterAll, beforeAll, vi } from 'vitest';
import { getAuth } from '@/server/auth';
import { getDb, newId, openLocal, openServer, type Db } from '@/server/db';
import { analysis, job, sculpture, track, user } from '@/server/schema';

const SITE = 'http://localhost:3100';

/** A fresh database in memory, or the Postgres in TEST_DATABASE_URL. */
export function withServer(): { db: Db } {
  const context = {} as { db: Db };
  const folder = mkdtempSync(join(tmpdir(), 'resonance-'));
  beforeAll(async () => {
    vi.stubEnv('DATA_DIR', folder);
    vi.stubEnv('WORKER_TOKEN', 'worker-token');
    vi.stubEnv('ADMIN_EMAILS', 'admin@example.com');
    vi.stubEnv('AUTH_LIMITS', 'off');
    vi.spyOn(console, 'log').mockImplementation(() => {});
    (globalThis as { resonanceDb?: Promise<Db> }).resonanceDb = openLocal();
    context.db = await getDb();
  });
  afterAll(() => rmSync(folder, { recursive: true, force: true }));
  return context;
}

/** For the tests that need many real connections at once. */
export async function openPostgres(url: string): Promise<Db> {
  const { migrate } = await import('drizzle-orm/node-postgres/migrator');
  const db = await openServer(url, 12);
  await migrate(db as never, { migrationsFolder: join(process.cwd(), 'drizzle') });
  return db;
}

type Handler = (
  request: Request,
  context: { params: Promise<Record<string, string>> },
) => Promise<Response>;

/** Calls a route as a browser would, with a session if a cookie is given. */
export async function call(
  handler: Handler,
  method: string,
  {
    cookie,
    body,
    params = {},
    origin = SITE,
    headers = {},
  }: {
    cookie?: string;
    body?: unknown;
    params?: Record<string, string>;
    origin?: string | null;
    headers?: Record<string, string>;
  } = {},
): // eslint-disable-next-line @typescript-eslint/no-explicit-any
Promise<{ status: number; data: any; response: Response }> {
  const request = new Request(`${SITE}/api`, {
    method,
    headers: { ...(cookie && { cookie }), ...(origin && { origin }), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const response = await handler(request, { params: Promise.resolve(params) });
  const json = response.headers.get('content-type')?.includes('json');
  return { status: response.status, data: json ? await response.json() : null, response };
}

export const asWorker = { origin: null, headers: { authorization: 'Bearer worker-token' } };

/** Signs up through Better Auth, confirms the address and returns the session cookie. */
export async function member(db: Db, name: string) {
  const { eq } = await import('drizzle-orm');
  const auth = await getAuth();
  const email = `${name}@example.com`;
  const password = 'a long enough password';
  await auth.api.signUpEmail({ body: { name, email, password } });
  await db.update(user).set({ emailVerified: true }).where(eq(user.email, email));
  const response = await auth.api.signInEmail({ body: { email, password }, asResponse: true });
  const cookie = response.headers
    .getSetCookie()
    .map((line) => line.split(';')[0])
    .join('; ');
  const [row] = await db.select().from(user).where(eq(user.email, email));
  return { id: row!.id, email, password, cookie };
}

/** A person without a login, for tests below the routes. */
export async function person(db: Db): Promise<string> {
  const id = newId();
  await db.insert(user).values({ id, name: id, email: `${id}@example.com` });
  return id;
}

export const sampleAnalysis = (sha256 = 'a'.repeat(64)): Analysis => {
  const file = join(process.cwd(), 'public/tracks/slow-glass.json');
  const { analysis } = JSON.parse(readFileSync(file, 'utf8')) as { analysis: Analysis };
  return { ...analysis, source: { ...analysis.source, sha256 } };
};

/** A track that waits in the queue. */
export async function waitingTrack(db: Db, ownerId: string) {
  const [trackId, sculptureId, jobId] = [newId(), newId(), newId()];
  await db.insert(track).values({
    id: trackId,
    ownerId,
    fileName: 'song.mp3',
    storageKey: newId() + newId(),
    bytes: 1000,
    type: 'audio/mpeg',
    rightsConfirmedAt: new Date(),
  });
  await db.insert(sculpture).values({ id: sculptureId, ownerId, trackId, title: 'Song' });
  await db.insert(job).values({ id: jobId, ownerId, trackId });
  return { trackId, sculptureId, jobId };
}

/** A finished sculpture. */
export async function finishedPiece(
  db: Db,
  ownerId: string,
  visibility: 'private' | 'unlisted' | 'public',
) {
  const { eq } = await import('drizzle-orm');
  const ids = await waitingTrack(db, ownerId);
  const analysisId = newId();
  const data = sampleAnalysis((newId() + newId()).replace(/\W/g, '0').padEnd(64, '0'));
  await db.insert(analysis).values({
    id: analysisId,
    ownerId,
    sha256: data.source.sha256,
    version: data.analysisVersion,
    data,
  });
  await db
    .update(sculpture)
    .set({ analysisId, family: 'bloom', fingerprint: data.fingerprint, visibility })
    .where(eq(sculpture.id, ids.sculptureId));
  await db.update(job).set({ state: 'done' }).where(eq(job.id, ids.jobId));
  return ids.sculptureId;
}
