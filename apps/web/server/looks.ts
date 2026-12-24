import 'server-only';
import { generateForm, packDistant, type Form } from '@resonance/form';
import { eq } from 'drizzle-orm';
import { materialOf } from '@/lib/describe';
import { peakMoment } from '@/lib/moment';
import type { Db } from './db';
import { countUse } from './http';
import { analysis, look, type sculpture } from './schema';

type Piece = Pick<typeof sculpture.$inferSelect, 'id' | 'family' | 'material' | 'analysisId'>;

async function grow(db: Db, piece: Piece) {
  const [found] = await db.select().from(analysis).where(eq(analysis.id, piece.analysisId!));
  const data = found!.data;
  const form = generateForm({ analysis: data, family: piece.family!, seed: data.source.sha256 });
  return { data, form };
}

const saveForm = (db: Db, piece: Piece, form: Form) => {
  const fresh = { family: piece.family!, form: packDistant(form), material: null, still: null };
  return db
    .insert(look)
    .values({ sculptureId: piece.id, ...fresh })
    .onConflictDoUpdate({ target: look.sculptureId, set: fresh });
};

/** Makes the small form that the gallery shows from afar, unless it is there already. */
export async function keepForm(db: Db, piece: Piece): Promise<void> {
  const [found] = await db
    .select({ family: look.family })
    .from(look)
    .where(eq(look.sculptureId, piece.id));
  if (found?.family !== piece.family) await saveForm(db, piece, (await grow(db, piece)).form);
}

/** The still picture, drawn the first time someone asks for it. */
export async function stillOf(db: Db, piece: Piece): Promise<Uint8Array> {
  const material = materialOf(piece.family!, piece.material);
  const [found] = await db.select().from(look).where(eq(look.sculptureId, piece.id));
  if (found?.still && found.family === piece.family && found.material === material) {
    return found.still;
  }
  // Drawing takes about a second of work, so nobody can ask for it endlessly.
  await countUse(db, `draw:${piece.id}`, 30, 3600);
  const { data, form } = await grow(db, piece);
  // Loaded only here, because sharp is large and most requests never draw.
  const { drawStill } = await import('./still');
  const still = await drawStill(form, material, peakMoment(data));
  if (found?.family !== piece.family) await saveForm(db, piece, form);
  await db.update(look).set({ still, material }).where(eq(look.sculptureId, piece.id));
  return still;
}
