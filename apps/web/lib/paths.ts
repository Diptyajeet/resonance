import type { Family } from '@resonance/form';
import { HOUSE } from '@/server/house';
import { materialOf } from './describe';
import type { Material } from './materials';

/** Seed works are files of the site itself. Everything else goes through the access rules. */
interface Known {
  id: string;
  ownerId: string;
}

/** The address of a piece's page. */
export const pathOf = ({ id, ownerId }: Known): string =>
  ownerId === HOUSE ? `/works/${id}` : `/s/${id}`;

export const analysisPath = ({ id, ownerId }: Known): string =>
  ownerId === HOUSE ? `/tracks/${id}.json` : `/api/sculptures/${id}/analysis`;

export const audioPath = ({ id, ownerId }: Known): string =>
  ownerId === HOUSE ? `/tracks/${id}.mp3` : `/api/sculptures/${id}/audio`;

/** A square picture. The last part changes with the look, so that no old one is shown. */
export const pictureOf = (
  piece: Known & { family: Family | null; material: Material | null },
): string =>
  piece.ownerId === HOUSE
    ? `/stills/${piece.id}-square.webp`
    : `/api/sculptures/${piece.id}/still?${piece.family}-${materialOf(piece.family!, piece.material)}`;
