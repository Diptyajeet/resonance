import 'server-only';
import { randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const value = (name: string) => process.env[name] || undefined;

/** Without a database address everything runs on this computer, with files in `.data`. */
export const isLocal = () => !value('DATABASE_URL');

export const dataFolder = () =>
  resolve(/* turbopackIgnore: true */ value('DATA_DIR') ?? join(process.cwd(), '../../.data'));

export const siteUrl = () => value('SITE_URL') ?? 'http://localhost:3100';

/** A local secret is made once and kept, so sign-ins survive a restart. */
function localSecret(): string {
  const file = join(dataFolder(), 'secret');
  try {
    return readFileSync(file, 'utf8');
  } catch {
    mkdirSync(dataFolder(), { recursive: true });
    const secret = randomBytes(32).toString('hex');
    writeFileSync(file, secret, { mode: 0o600 });
    return secret;
  }
}

export function required(name: string): string {
  const found = value(name);
  if (!found) throw new Error(`${name} is not set. See .env.example.`);
  return found;
}

export const secret = () => (isLocal() ? localSecret() : required('AUTH_SECRET'));
export const workerToken = () => value('WORKER_TOKEN');
export const cronSecret = () => value('CRON_SECRET');

/** Where listening rooms are, or null if this site has none. */
export function roomService(): { url: string; secret: string } | null {
  const url = value('ROOMS_URL') ?? (isLocal() ? 'ws://127.0.0.1:8012' : undefined);
  const shared = value('ROOMS_SECRET');
  // Opening a room needs an account.
  return hasAccounts() && url && shared ? { url, secret: shared } : null;
}

/**
 * A site without mail, storage and an audio service can still show its own works. With
 * ACCOUNTS=off nobody can sign in or add anything, and proxy.ts closes the pages for it.
 */
export const hasAccounts = () => value('ACCOUNTS') !== 'off';

export const adminEmails = () =>
  (value('ADMIN_EMAILS') ?? '')
    .split(',')
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);
