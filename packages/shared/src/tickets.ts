import { z } from 'zod';
import type { ToRoom } from './room.ts';

/**
 * Short notes that the site signs and the room service trusts. The two share a secret and
 * nothing else: the room service never sees the database.
 */
const id = z.string().min(1).max(64);
const piece = z.strictObject({ id, duration: z.number().positive().max(3600) });

export const ticketShape = z.discriminatedUnion('k', [
  z.strictObject({
    k: z.literal('enter'),
    room: id,
    who: id,
    name: z.string().max(80),
    /** Made the room, and so gets control on arrival. */
    maker: z.boolean(),
    /** What plays if the room has nothing yet. */
    piece: piece.nullable(),
    made: z.number(),
    ends: z.number(),
  }),
  z.strictObject({
    k: z.literal('piece'),
    room: id,
    piece,
    made: z.number(),
    ends: z.number(),
  }),
  z.strictObject({
    /** The piece may no longer be heard by others. */
    k: z.literal('withdraw'),
    room: id,
    piece: id,
    made: z.number(),
    ends: z.number(),
  }),
]);

export type Ticket = z.infer<typeof ticketShape>;
export type TicketOf<K extends Ticket['k']> = Extract<Ticket, { k: K }>;

/** What browsers may send into a room. */
export const messageShape: z.ZodType<ToRoom> = z.discriminatedUnion('t', [
  z.strictObject({ t: z.literal('ping'), at: z.number() }),
  z.strictObject({ t: z.literal('play') }),
  z.strictObject({ t: z.literal('pause') }),
  z.strictObject({ t: z.literal('seek'), to: z.number().min(0).max(3600) }),
  z.strictObject({ t: z.literal('piece'), ticket: z.string().max(1500) }),
  z.strictObject({ t: z.literal('give'), who: id }),
  z.strictObject({ t: z.literal('pulse') }),
  z.strictObject({ t: z.literal('leave') }),
]);

const text = new TextEncoder();
const toText = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');
const toBytes = (given: string) =>
  Uint8Array.from(atob(given.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));

const keyFrom = (secret: string, use: 'sign' | 'verify') =>
  crypto.subtle.importKey('raw', text.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, [
    use,
  ]);

/** Only uses characters that are allowed in a WebSocket protocol name. */
export async function signTicket(secret: string, ticket: Ticket): Promise<string> {
  const body = toText(text.encode(JSON.stringify(ticket)));
  const mark = await crypto.subtle.sign('HMAC', await keyFrom(secret, 'sign'), text.encode(body));
  return `${body}.${toText(new Uint8Array(mark))}`;
}

/** The ticket, or null if it is forged, broken, too old or meant for something else. */
export async function readTicket<K extends Ticket['k']>(
  secret: string,
  given: string,
  kind: K,
  room: string,
  now: number,
): Promise<TicketOf<K> | null> {
  try {
    const [body, mark, ...rest] = given.split('.');
    if (!body || !mark || rest.length) return null;
    const key = await keyFrom(secret, 'verify');
    if (!(await crypto.subtle.verify('HMAC', key, toBytes(mark), text.encode(body)))) return null;
    const ticket = ticketShape.parse(JSON.parse(new TextDecoder().decode(toBytes(body))));
    if (ticket.k !== kind || ticket.room !== room || ticket.ends < now) return null;
    return ticket as TicketOf<K>;
  } catch {
    return null;
  }
}
