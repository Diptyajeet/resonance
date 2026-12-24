import 'server-only';
import { PRODUCT_NAME } from '@resonance/shared';
import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { removeFilesOf } from './account';
import { getDb } from './db';
import { adminEmails, hasAccounts, isLocal, secret, siteUrl } from './env';
import { sendMail } from './mail';
import * as schema from './schema';

async function create() {
  const db = await getDb();
  return betterAuth({
    appName: PRODUCT_NAME,
    baseURL: siteUrl(),
    secret: secret(),
    database: drizzleAdapter(db, { provider: 'pg', schema }),
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 10,
      requireEmailVerification: true,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: ({ user, url }) =>
        sendMail({
          to: user.email,
          subject: 'Choose a new password',
          text: `Open this link to choose a new password:\n${url}\n\nIf you did not ask for it, ignore this message.`,
        }),
    },
    emailVerification: {
      sendOnSignUp: true,
      sendOnSignIn: true,
      autoSignInAfterVerification: true,
      sendVerificationEmail: ({ user, url }) =>
        sendMail({
          to: user.email,
          subject: 'Confirm your address',
          text: `Open this link to confirm your address:\n${url}\n\nIf you did not make an account, ignore this message.`,
        }),
    },
    user: {
      additionalFields: {
        strikes: { type: 'number', input: false, defaultValue: 0 },
        suspendedAt: { type: 'date', input: false, required: false },
      },
      // Asks for the password. Rows go with the account, but files have to be removed by us.
      deleteUser: { enabled: true, beforeDelete: (user) => removeFilesOf(user.id) },
    },
    rateLimit: {
      // Only a local copy can switch this off, for tests that make many accounts.
      enabled: !(isLocal() && process.env.AUTH_LIMITS === 'off'),
      storage: 'database',
      window: 60,
      max: 100,
      customRules: {
        '/sign-in/email': { window: 60, max: 5 },
        '/sign-up/email': { window: 3600, max: 10 },
        '/request-password-reset': { window: 3600, max: 5 },
        '/send-verification-email': { window: 3600, max: 5 },
      },
    },
  });
}

export type Auth = Awaited<ReturnType<typeof create>>;
const store = globalThis as { resonanceAuth?: Promise<Auth> };
export const getAuth = () => (store.resonanceAuth ??= create());

export type Member = Auth['$Infer']['Session']['user'];

export async function currentUser(from?: Headers): Promise<Member | null> {
  if (!hasAccounts()) return null;
  const auth = await getAuth();
  const found = await auth.api.getSession({ headers: from ?? (await headers()) });
  return found?.user ?? null;
}

/** For pages. Comes back to `path` after signing in. */
export async function requireUser(path: string): Promise<Member> {
  const user = await currentUser();
  if (!user) redirect(`/sign-in?next=${encodeURIComponent(path)}`);
  return user;
}

export const isAdmin = (user: Member | null): boolean =>
  !!user?.emailVerified && adminEmails().includes(user.email.toLowerCase());
