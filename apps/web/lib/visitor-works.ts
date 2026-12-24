import 'server-only';
import type { Db } from '@/server/db';
import { analysisOf, type Sculpture } from '@/server/sculptures';
import { workFrom, type Work } from './works';

/** A visitor's piece in the same shape as the seed works, so both use the same view. */
export async function workOf(db: Db, piece: Sculpture): Promise<Work> {
  const { id, title, family, material } = piece;
  return workFrom(await analysisOf(db, piece), {
    slug: id,
    title,
    family: family!,
    material,
    analysis: `/api/sculptures/${id}/analysis`,
    audio: `/api/sculptures/${id}/audio`,
    still: null,
  });
}
