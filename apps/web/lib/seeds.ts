import slowGlass from '@resonance/form/fixtures/slow-glass.json';
import tinWeather from '@resonance/form/fixtures/tin-weather.json';
import undertow from '@resonance/form/fixtures/undertow.json';
import type { Analysis } from '@resonance/shared';

// JSON modules widen "major" to string. The service checked these files before saving them.
export const SEEDS = {
  undertow: { title: 'Undertow', analysis: undertow as Analysis },
  'slow-glass': { title: 'Slow Glass', analysis: slowGlass as Analysis },
  'tin-weather': { title: 'Tin Weather', analysis: tinWeather as Analysis },
};

export type SeedSlug = keyof typeof SEEDS;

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
