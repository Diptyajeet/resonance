import type { Analysis } from '@resonance/shared';
import { clamp, smooth } from './maths.ts';

/** Which section a moment falls in. Time is in seconds. */
export function sectionAt(analysis: Analysis, time: number): number {
  const { sections } = analysis.structure;
  const found = sections.findIndex((section) => time < section.end);
  return found < 0 ? sections.length - 1 : found;
}

/** Section values as a stepped curve, softened by a share of the track. */
export function bySection(
  analysis: Analysis,
  steps: number,
  softness: number,
  pick: (index: number) => number,
): Float64Array {
  const { duration } = analysis.source;
  const values = Array.from({ length: steps }, (_, i) =>
    pick(sectionAt(analysis, (i / (steps - 1)) * duration)),
  );
  return smooth(values, steps, softness);
}

/** Section energy, where 0 is this track's calmest section and 1 its strongest. */
export function force(analysis: Analysis, steps: number, softness: number): Float64Array {
  const { sections } = analysis.structure;
  const level = bySection(analysis, steps, softness, (i) => sections[i]!.energy);
  const low = Math.min(...level);
  const contrast = Math.max(Math.max(...level) - low, 0.12);
  return level.map((v) => clamp((v - low) / contrast));
}

export const groupCount = (analysis: Analysis): number =>
  Math.max(...analysis.structure.sections.map((section) => section.group)) + 1;

/** Beats as shares of the track. Empty when the pulse is unclear. */
export function beatsOf({ rhythm, source }: Analysis): { at: number; strength: number }[] {
  if (!rhythm.clear) return [];
  return rhythm.beats.map((time, i) => ({
    at: clamp(time / source.duration),
    strength: rhythm.beatStrength[i]!,
  }));
}
