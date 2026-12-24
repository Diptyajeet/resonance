import type { Analysis } from '@resonance/shared';

/** The strongest beat inside the most intense section, as a share of the track. */
export function peakMoment({ structure, rhythm, source }: Analysis): number {
  const section = structure.sections[structure.peak]!;
  const middle = (section.start + section.end) / 2;
  let best = middle;
  let strength = -1;
  rhythm.beats.forEach((time, i) => {
    const inside = time > section.start + 2 && time < section.end - 2;
    if (inside && rhythm.beatStrength[i]! > strength) {
      strength = rhythm.beatStrength[i]!;
      best = time;
    }
  });
  return best / source.duration;
}
