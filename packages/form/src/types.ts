import type { Analysis } from '@resonance/shared';

/** Raise this whenever the same input can produce a different form. */
export const FORM_VERSION = 1;

export const FAMILIES = ['ribbon'] as const;
export type Family = (typeof FAMILIES)[number];

export interface FormInput {
  analysis: Analysis;
  family: Family;
  /** Changes small free choices, never anything that stands for the music. */
  seed: string;
}

export interface Mesh {
  positions: Float32Array;
  normals: Float32Array;
  /** Linear RGB, one per vertex. */
  colours: Float32Array;
  /** Moment in the track each vertex belongs to, from 0 to 1. */
  time: Float32Array;
  /** Half the local thickness, in the same units as the positions. */
  depth: Float32Array;
  index: Uint32Array;
}

export interface Form {
  version: number;
  family: Family;
  /** From full detail to distant. */
  levels: [Mesh, Mesh, Mesh];
  /** Evenly spaced in time: xyz of the form's centre line. Used for scrubbing and labels. */
  path: Float32Array;
}

/** Every form fits inside a sphere of this radius around the origin. */
export const BOUND_RADIUS = 1;
export const TRIANGLE_LIMITS = [140_000, 9_000, 1_000] as const;
