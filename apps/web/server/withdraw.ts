import 'server-only';
import { signTicket } from '@resonance/shared/tickets';
import { and, eq, inArray, isNull, lt, notInArray, or, sql, type SQL } from 'drizzle-orm';
import type { Db } from './db';
import { roomService } from './env';
import { room, roomPiece, sculpture, user } from './schema';

const TICKET_LASTS = 60_000;
/** A link to a room works this long. */
const ROOM_DAYS = 30;

/**
 * Takes pieces out of the listening rooms that may be playing them. Call it after the piece has
 * become private: a room that is offered it at the same moment then either finds it private, or
 * is already in this list.
 */
export async function withdrawFromRooms(db: Db, pieces: string[]): Promise<void> {
  if (pieces.length) await withdraw(db, inArray(roomPiece.sculptureId, pieces));
}

/** Before rooms are deleted. Without its row, a room could not be told about a piece later. */
export async function emptyRooms(db: Db, which: SQL): Promise<void> {
  const rooms = db.select({ id: room.id }).from(room).where(which);
  await withdraw(db, inArray(roomPiece.roomId, rooms));
}

async function withdraw(db: Db, which: SQL): Promise<void> {
  const service = roomService();
  if (!service) return;
  const places = await db.select().from(roomPiece).where(which);
  await Promise.all(
    places.map(async ({ roomId, sculptureId }) => {
      const made = Date.now();
      const ticket = await signTicket(service.secret, {
        ...{ k: 'withdraw', room: roomId, piece: sculptureId },
        ...{ made, ends: made + TICKET_LASTS },
      });
      try {
        const answer = await fetch(
          `${service.url.replace(/^ws/, 'http')}/rooms/${roomId}/withdraw`,
          {
            method: 'POST',
            headers: { authorization: `Bearer ${ticket}` },
            signal: AbortSignal.timeout(4000),
          },
        );
        if (!answer.ok) throw new Error(`The room service answered ${answer.status}.`);
        await db
          .delete(roomPiece)
          .where(and(eq(roomPiece.roomId, roomId), eq(roomPiece.sculptureId, sculptureId)));
      } catch (error) {
        // The row stays, so the daily tidying tries again.
        console.error(`A piece was not taken out of room ${roomId}.`, error);
      }
    }),
  );
}

/** Forgets old rooms, and repeats what the room service did not hear the first time. */
export async function tidyRooms(db: Db): Promise<void> {
  const old = lt(room.createdAt, sql`now() - ${ROOM_DAYS} * interval '1 day'`);
  await emptyRooms(db, old);
  // Those that did not answer stay until the next time.
  const busy = db.select({ id: roomPiece.roomId }).from(roomPiece);
  await db.delete(room).where(and(old, notInArray(room.id, busy)));
  const late = await db
    .selectDistinct({ id: roomPiece.sculptureId })
    .from(roomPiece)
    .leftJoin(sculpture, eq(sculpture.id, roomPiece.sculptureId))
    .leftJoin(user, eq(user.id, sculpture.ownerId))
    .where(
      or(
        isNull(sculpture.id),
        eq(sculpture.visibility, 'private'),
        sql`${sculpture.removedAt} is not null`,
        sql`${user.suspendedAt} is not null`,
      ),
    );
  await withdrawFromRooms(
    db,
    late.map(({ id }) => id),
  );
}
