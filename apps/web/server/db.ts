import 'server-only';
import { randomBytes } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type { PgliteDatabase } from 'drizzle-orm/pglite';
import { dataFolder, isLocal, required } from './env';
import * as schema from './schema';

/** Both drivers offer the same calls, so the rest of the code knows only this type. */
export type Db = PgliteDatabase<typeof schema>;

const migrationsFolder = join(process.cwd(), 'drizzle');

/** Postgres inside this process. Pass no folder to keep it in memory, as the tests do. */
export async function openLocal(folder?: string): Promise<Db> {
  const { PGlite } = await import('@electric-sql/pglite');
  const { drizzle } = await import('drizzle-orm/pglite');
  const { migrate } = await import('drizzle-orm/pglite/migrator');
  if (folder) mkdirSync(folder, { recursive: true });
  const db = drizzle(new PGlite(folder), { schema });
  await migrate(db, { migrationsFolder });
  return db;
}

export async function openServer(connectionString: string, max = 5): Promise<Db> {
  const { Pool } = await import('pg');
  const { drizzle } = await import('drizzle-orm/node-postgres');
  return drizzle(new Pool({ connectionString, max }), { schema }) as unknown as Db;
}

// Kept on the global object, because Next.js loads this file once for each group of routes and
// a local database allows only one opener.
const store = globalThis as { resonanceDb?: Promise<Db> };

export const getDb = (): Promise<Db> =>
  (store.resonanceDb ??= isLocal()
    ? openLocal(join(dataFolder(), 'db'))
    : openServer(required('DATABASE_URL')));

/** 96 random bits, safe in links. */
export const newId = () => randomBytes(12).toString('base64url');
