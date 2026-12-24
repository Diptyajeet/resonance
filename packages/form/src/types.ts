import type { Analysis } from '@resonance/shared';

/** Raise this whenever the same input can produce a different form. */
export const FORM_VERSION = 2;

export const FAMILIES = ['ribbon', 'bloom', 'monolith', 'swarm'] as const;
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

/** A part of the sculpture that can be explained. */
export interface Feature {
  id: string;
  /** What is seen. */
  title: string;
  /** The musical cause, with its measurement. */
  cause: string;
  /** When it happens, from 0 to 1. */
  time: number;
  /** Where it is on the form. */
  point: [number, number, number];
}

export interface Form {
  version: number;
  family: Family;
  /** From full detail to distant. */
  levels: [Mesh, Mesh, Mesh];
  /** Evenly spaced in time: xyz of the form's centre line. Used for scrubbing and labels. */
  path: Float32Array;
  /** Evenly spaced in time: how far to turn the form so that the moment faces the visitor. */
  turn: Float32Array;
  /** Whether time runs along one line, or is spread over the surface. */
  scrub: 'path' | 'surface';
  /** A pin holds the piece in the air. A base stands on the floor. */
  stand: 'pin' | 'base';
  features: Feature[];
}

/** What each family builds. The shared parts are added afterwards. */
export interface Shape {
  levels: Mesh[];
  path: Float32Array;
  scrub: Form['scrub'];
  stand: Form['stand'];
  /** What this family does with the measurements, for the labels. */
  words: {
    peak: string;
    beat: string;
    /** Beats for each mark, when marks stand for more than one. */
    every?: number;
    bass: string;
    tension: string;
  };
}

/** Every form fits inside a sphere of this radius around the origin. */
export const BOUND_RADIUS = 1;
export const PATH_STEPS = 256;
export const TRIANGLE_LIMITS = [140_000, 9_000, 1_000] as const;
