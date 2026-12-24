import 'server-only';
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { lt, sql } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { currentUser, isAdmin, type Member } from './auth';
import { getDb, type Db } from './db';
import { cronSecret, secret, siteUrl, workerToken } from './env';
import { throttle } from './schema';

/** A refusal that the visitor may read. Anything else becomes a plain "went wrong". */
export class Refusal extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** Also used for things that exist but are private, so that nobody can tell the difference. */
export const notFound = () => new Refusal(404, 'Not found.');

interface Context<User, Body> {
  db: Db;
  request: Request;
  params: Record<string, string>;
  user: User;
  body: Body;
}

type Who = 'anyone' | 'member' | 'admin' | 'worker' | 'cron';
type UserFor<W extends Who> = W extends 'member' | 'admin'
  ? Member
  : W extends 'anyone'
    ? Member | null
    : null;

interface Rules<W extends Who, S extends z.ZodType> {
  who: W;
  body?: S;
  /** At most this many calls in so many seconds, for each person or address. */
  limit?: { name: string; max: number; seconds: number };
}

const MOST_BYTES = 2_000_000;

const sameText = (a: string, b: string) => {
  const hash = (text: string) => createHash('sha256').update(text).digest();
  return timingSafeEqual(hash(a), hash(b));
};

/**
 * Every route goes through here: who is calling, from which site, how often and with what.
 * Forgetting a check would mean leaving out `who`, which does not compile.
 */
export function route<W extends Who, S extends z.ZodType = z.ZodUndefined>(
  rules: Rules<W, S>,
  run: (context: Context<UserFor<W>, z.output<S>>) => Promise<unknown>,
) {
  return async (
    request: Request,
    { params }: { params: Promise<Record<string, string>> },
  ): Promise<Response> => {
    try {
      const db = await getDb();
      let user: Member | null = null;
      if (rules.who === 'worker' || rules.who === 'cron') {
        const token = rules.who === 'worker' ? workerToken() : cronSecret();
        const given = request.headers.get('authorization') ?? '';
        if (!token || !sameText(given, `Bearer ${token}`)) throw new Refusal(401, 'Not allowed.');
      } else {
        // Browsers always send Origin with a change. Another site's form is refused here.
        if (request.method !== 'GET' && request.headers.get('origin') !== siteUrl()) {
          throw new Refusal(403, 'This request came from another site.');
        }
        user = await currentUser(request.headers);
        if (rules.who === 'member' && !user) throw new Refusal(401, 'Please sign in first.');
        if (rules.who === 'admin' && !isAdmin(user)) throw notFound();
      }
      if (rules.limit) {
        const { name, max, seconds } = rules.limit;
        await countUse(db, `${name}:${user?.id ?? visitorKey(request)}`, max, seconds);
      }
      const body = rules.body ? await readBody(request, rules.body) : undefined;
      const answer = await run({
        db,
        request,
        params: await params,
        user: user as UserFor<W>,
        body: body as z.output<S>,
      });
      if (answer instanceof Response) return answer;
      return answer === undefined ? new Response(null, { status: 204 }) : NextResponse.json(answer);
    } catch (error) {
      if (error instanceof Refusal) {
        return NextResponse.json({ error: error.message }, { status: error.status });
      }
      console.error(error);
      return NextResponse.json({ error: 'Something went wrong. Try again.' }, { status: 500 });
    }
  };
}

async function readBody<S extends z.ZodType>(request: Request, shape: S): Promise<z.output<S>> {
  if (Number(request.headers.get('content-length') ?? 0) > MOST_BYTES) {
    throw new Refusal(413, 'That is too large.');
  }
  const text = await request.text();
  if (text.length > MOST_BYTES) throw new Refusal(413, 'That is too large.');
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Refusal(400, 'The request could not be read.');
  }
  const result = shape.safeParse(data);
  if (result.success) return result.data;
  throw new Refusal(400, result.error.issues[0]?.message ?? 'Something is missing.');
}

/** Tells visitors apart for a short time without keeping their addresses. */
export function visitorKey(request: Request): string {
  const address = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown';
  return createHmac('sha256', secret()).update(address).digest('hex').slice(0, 24);
}

/** Refuses once something has happened more than `max` times in so many seconds. */
export async function countUse(
  db: Db,
  key: string,
  max: number,
  seconds: number,
  message = 'That was a lot in a short time. Try again later.',
): Promise<void> {
  // Old rows are of no use. Cleaning up now and then keeps the table small.
  if (Math.random() < 0.01) await db.delete(throttle).where(lt(throttle.resetsAt, sql`now()`));
  const resetsAt = sql`now() + ${seconds} * interval '1 second'`;
  const [row] = await db
    .insert(throttle)
    .values({ key, count: 1, resetsAt })
    .onConflictDoUpdate({
      target: throttle.key,
      set: {
        count: sql`case when ${throttle.resetsAt} < now() then 1 else ${throttle.count} + 1 end`,
        resetsAt: sql`case when ${throttle.resetsAt} < now() then ${resetsAt} else ${throttle.resetsAt} end`,
      },
    })
    .returning({ count: throttle.count });
  if (row!.count > max) throw new Refusal(429, message);
}
