import 'server-only';
import type { Db } from '@/server/db';
import { HOUSE } from '@/server/house';
import { analysisOf, type Sculpture } from '@/server/sculptures';
import { analysisPath, audioPath, pictureOf } from './paths';
import { workFrom, type Work } from './works';

/** Any piece in the shape that the sculpture view uses. */
export async function workOf(db: Db, piece: Sculpture): Promise<Work> {
  const { id, title, family, material } = piece;
  return workFrom(await analysisOf(db, piece), {
    slug: id,
    title,
    family: family!,
    material,
    analysis: analysisPath(piece),
    audio: audioPath(piece),
    still: piece.ownerId === HOUSE ? id : pictureOf(piece),
  });
}
