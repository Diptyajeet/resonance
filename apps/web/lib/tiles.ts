import type { Family } from '@resonance/form';
import type { Material } from './materials';

/** The gallery floor is sent in squares of this size. About a dozen pieces stand on each. */
export const TILE = 12;

export interface TilePiece {
  id: string;
  title: string;
  ownerId: string;
  owner: string;
  family: Family;
  material: Material | null;
  x: number;
  y: number;
  /** The packed form, in base64. See packages/form/src/distant.ts. */
  form: string;
}

export type Tile = TilePiece[];
