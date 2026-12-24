import 'server-only';
import { createHmac } from 'node:crypto';
import type { RoomPiece } from '@resonance/shared/room';
import { signTicket } from '@resonance/shared/tickets';
import { and, desc, eq, isNull } from 'drizzle-orm';
import type { Member } from './auth';
import { newId, type Db } from './db';
import { roomService, secret } from './env';
import { notFound, Refusal } from './http';
import { analysis, room, roomPiece, sculpture, user } from './schema';
import { findSculpture, visibleTo } from './sculptures';
import { mayTakePart } from './social';

/** Only for opening a connection, not for how long it lasts. */
const TICKET_LASTS = 2 * 60_000;

function service() {
  const found = roomService();
  if (!found) throw new Refusal(503, 'Listening rooms are not available right now.');
  return found;
}

/** Rooms are found only by their link. Those of closed accounts are gone. */
export async function findRoom(db: Db, id: string) {
  const [found] = await db
    .select({ id: room.id, ownerId: room.ownerId, owner: user.name })
    .from(room)
    .innerJoin(user, eq(user.id, room.ownerId))
    .where(and(eq(room.id, id), isNull(user.suspendedAt)));
  if (!found) throw notFound();
  return found;
}

/**
 * Notes that a room may get this piece, and only then checks whether strangers may hear it.
 * See withdrawFromRooms for why the order matters.
 */
async function offer(db: Db, roomId: string, sculptureId: string): Promise<RoomPiece> {
  await db
    .insert(roomPiece)
    .values({ roomId, sculptureId })
    .onConflictDoUpdate({
      target: [roomPiece.roomId, roomPiece.sculptureId],
      set: { createdAt: new Date() },
    });
  try {
    // As a stranger, because everyone in the room will hear it.
    const piece = await findSculpture(db, sculptureId, null);
    const [found] = await db
      .select({ data: analysis.data })
      .from(analysis)
      .where(eq(analysis.id, piece.analysisId!));
    return { id: sculptureId, duration: found!.data.source.duration };
  } catch (error) {
    await db
      .delete(roomPiece)
      .where(and(eq(roomPiece.roomId, roomId), eq(roomPiece.sculptureId, sculptureId)));
    throw error;
  }
}

export async function openRoom(db: Db, member: Member, sculptureId: string): Promise<string> {
  service();
  mayTakePart(member);
  const id = newId();
  await db.insert(room).values({ id, ownerId: member.id });
  try {
    await offer(db, id, sculptureId);
  } catch (error) {
    await db.delete(room).where(eq(room.id, id));
    throw error;
  }
  return id;
}

/** The last piece chosen for a room, if strangers may still hear it. */
export async function pieceOf(db: Db, roomId: string): Promise<string | null> {
  const [found] = await db
    .select({ id: sculpture.id })
    .from(roomPiece)
    .innerJoin(sculpture, eq(sculpture.id, roomPiece.sculptureId))
    .innerJoin(user, eq(user.id, sculpture.ownerId))
    .where(and(eq(roomPiece.roomId, roomId), visibleTo(null, false)))
    .orderBy(desc(roomPiece.createdAt))
    .limit(1);
  return found?.id ?? null;
}

/**
 * What a guest is called in the room. Everyone there can see it, so it is made from their cookie
 * in a way that does not give the cookie away.
 */
const guestId = (cookie: string) =>
  `guest-${createHmac('sha256', secret()).update(`guest ${cookie}`).digest('base64url').slice(0, 16)}`;

/** A ticket to come in. The room service trusts nothing else. */
export async function enterRoom(db: Db, id: string, member: Member | null, guest: string) {
  const { url, secret: key } = service();
  const { ownerId } = await findRoom(db, id);
  const made = Date.now();
  const chosen = await pieceOf(db, id);
  const piece = chosen ? await offer(db, id, chosen).catch(() => null) : null;
  const who = member?.id ?? guestId(guest);
  const name = member?.name ?? 'Guest';
  const ticket = await signTicket(key, {
    ...{ k: 'enter', room: id, who, name: name.slice(0, 80), maker: member?.id === ownerId },
    ...{ piece, made, ends: made + TICKET_LASTS },
  });
  return { url: `${url}/rooms/${id}`, ticket, who };
}

/** A ticket to play a piece. It only works for whoever is in control of the room. */
export async function offerPiece(db: Db, id: string, sculptureId: string): Promise<string> {
  const { secret: key } = service();
  await findRoom(db, id);
  const made = Date.now();
  const piece = await offer(db, id, sculptureId);
  return signTicket(key, { k: 'piece', room: id, piece, made, ends: made + TICKET_LASTS });
}
