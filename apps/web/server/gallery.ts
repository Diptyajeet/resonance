import 'server-only';
import { and, asc, between, eq, isNotNull, isNull, ne, not, sql } from 'drizzle-orm';
import { TILE, type Tile } from '@/lib/tiles';
import type { Db } from './db';
import { arrange, placeFor, type Guest } from './layout';
import { keepForm } from './looks';
import { look, sculpture, user } from './schema';
import { listed } from './sculptures';
import { tellFollowers } from './notifications';

const NOWHERE = { x: null, y: null, homeX: null, homeY: null };

/** Only one placement at a time, or two newcomers could be given the same spot. */
const GALLERY_LOCK = sql`select pg_advisory_xact_lock(7302)`;

const guests = async (db: Db): Promise<Guest[]> => {
  const rows = await db
    .select({
      id: sculpture.id,
      vector: sculpture.fingerprint,
      x: sculpture.x,
      y: sculpture.y,
      homeX: sculpture.homeX,
      homeY: sculpture.homeY,
    })
    .from(sculpture)
    .innerJoin(user, eq(user.id, sculpture.ownerId))
    .where(and(listed, isNotNull(sculpture.fingerprint)))
    .orderBy(asc(sculpture.createdAt), asc(sculpture.id));
  return rows.map(({ id, vector, x, y, homeX, homeY }) => ({
    id,
    vector: vector!,
    at: x === null || y === null ? null : [x, y],
    home: homeX === null || homeY === null ? null : [homeX, homeY],
  }));
};

/** Gives a piece its place when it becomes public, and takes it away when it stops being so. */
export async function settle(db: Db, id: string): Promise<void> {
  const [piece] = await db
    .select({
      id: sculpture.id,
      ownerId: sculpture.ownerId,
      family: sculpture.family,
      material: sculpture.material,
      analysisId: sculpture.analysisId,
      x: sculpture.x,
    })
    .from(sculpture)
    .innerJoin(user, eq(user.id, sculpture.ownerId))
    .where(and(eq(sculpture.id, id), listed));
  if (!piece) {
    await db.update(sculpture).set(NOWHERE).where(eq(sculpture.id, id));
    return;
  }
  await keepForm(db, piece);
  if (piece.x !== null) return;
  await db.transaction(async (tx) => {
    await tx.execute(GALLERY_LOCK);
    const all = await guests(tx as Db);
    const self = all.find((guest) => guest.id === id);
    // Made private again, or placed by someone else, while this was waiting.
    if (!self || self.at) return;
    const [x, y] = placeFor(self.vector, all);
    await tx.update(sculpture).set({ x, y, homeX: x, homeY: y }).where(eq(sculpture.id, id));
  });
  await tellFollowers(db, piece.ownerId, id);
}

/** The scheduled job: places whoever is missing and moves the others a little closer. */
export async function tidy(db: Db): Promise<{ pieces: number; moved: number }> {
  const missing = await db
    .select({
      id: sculpture.id,
      family: sculpture.family,
      material: sculpture.material,
      analysisId: sculpture.analysisId,
    })
    .from(sculpture)
    .innerJoin(user, eq(user.id, sculpture.ownerId))
    .leftJoin(look, eq(look.sculptureId, sculpture.id))
    .where(and(listed, isNull(look.sculptureId)));
  for (const piece of missing) await keepForm(db, piece);

  return db.transaction(async (tx) => {
    await tx.execute(GALLERY_LOCK);
    const all = await guests(tx as Db);
    const plan = arrange(all);
    const moves = all.flatMap(({ id, at }) => {
      const [x, y] = plan.get(id)!;
      return at && Math.hypot(at[0] - x, at[1] - y) < 0.01 ? [] : [{ id, x, y }];
    });
    if (moves.length) {
      await tx.execute(sql`
        update ${sculpture} set x = moves.x, y = moves.y,
          home_x = coalesce(home_x, moves.x), home_y = coalesce(home_y, moves.y)
        from jsonb_to_recordset(${JSON.stringify(moves)}::jsonb) as moves(id text, x real, y real)
        where ${sculpture.id} = moves.id`);
    }
    // Removed pieces and closed accounts leave without passing through settle().
    await tx
      .update(sculpture)
      .set(NOWHERE)
      .where(
        and(
          isNotNull(sculpture.x),
          not(
            sql`exists (select 1 from ${user} where ${user.id} = ${sculpture.ownerId} and ${listed})`,
          ),
        ),
      );
    return { pieces: all.length, moved: moves.length };
  });
}

/** Where there is something to see, so the browser never asks for empty floor. */
export async function floorPlan(db: Db): Promise<[x: number, y: number, pieces: number][]> {
  const column = sql<number>`floor(${sculpture.x} / ${sql.raw(String(TILE))})::int`;
  const row = sql<number>`floor(${sculpture.y} / ${sql.raw(String(TILE))})::int`;
  const rows = await db
    .select({ column, row, pieces: sql<number>`count(*)::int` })
    .from(sculpture)
    .innerJoin(user, eq(user.id, sculpture.ownerId))
    .where(and(listed, isNotNull(sculpture.x)))
    .groupBy(column, row)
    .orderBy(row, column);
  return rows.map((tile) => [tile.column, tile.row, tile.pieces]);
}

/** Everything that stands on one square of the floor. */
export async function tileAt(db: Db, column: number, row: number): Promise<Tile> {
  const rows = await db
    .select({
      id: sculpture.id,
      title: sculpture.title,
      ownerId: sculpture.ownerId,
      owner: user.name,
      family: sculpture.family,
      material: sculpture.material,
      x: sculpture.x,
      y: sculpture.y,
      form: look.form,
    })
    .from(sculpture)
    .innerJoin(user, eq(user.id, sculpture.ownerId))
    .innerJoin(look, eq(look.sculptureId, sculpture.id))
    .where(
      and(
        listed,
        between(sculpture.x, column * TILE, (column + 1) * TILE),
        between(sculpture.y, row * TILE, (row + 1) * TILE),
        // The far edges belong to the next squares.
        ne(sculpture.x, (column + 1) * TILE),
        ne(sculpture.y, (row + 1) * TILE),
      ),
    )
    .orderBy(asc(sculpture.id));
  return rows.map(({ form, family, x, y, ...rest }) => ({
    ...rest,
    family: family!,
    x: x!,
    y: y!,
    form: Buffer.from(form).toString('base64'),
  }));
}

/** Where a visit begins: among the most pieces, not on empty floor between them. */
export async function middleOf(db: Db): Promise<{ x: number; y: number }> {
  const [found] = await db
    .select({
      x: sql<number>`coalesce(percentile_cont(0.5) within group (order by ${sculpture.x}), 0)::real`,
      y: sql<number>`coalesce(percentile_cont(0.5) within group (order by ${sculpture.y}), 0)::real`,
    })
    .from(sculpture)
    .innerJoin(user, eq(user.id, sculpture.ownerId))
    .where(and(listed, isNotNull(sculpture.x)));
  return found!;
}
