import type { Analysis } from '@resonance/shared';

/** What the worker finds, in the order it finds it. */
export const STAGES = ['rhythm', 'pitch', 'energy'] as const;
export type GrowthStage = (typeof STAGES)[number];

/**
 * The analysis as it stood after a stage. Anything not yet known is set to an even middle, so
 * only what has been measured shapes the sculpture.
 */
export function upTo(analysis: Analysis, stage: GrowthStage): Analysis {
  if (stage === 'energy') return analysis;
  const { curves, harmony, source, structure } = analysis;
  const flat = (value: number) => curves.energy.map(() => value);
  const noted = stage === 'pitch';
  return {
    ...analysis,
    harmony: noted
      ? harmony
      : { key: { ...harmony.key, clear: false }, chroma: Array.from({ length: 12 }, () => 0.5) },
    structure: {
      sections: [
        {
          start: 0,
          end: source.duration,
          group: 0,
          energy: 0.5,
          chroma: structure.sections[0]!.chroma,
        },
      ],
      peak: 0,
      peakRepeats: false,
    },
    curves: {
      ...curves,
      energy: flat(0.5),
      low: flat(0.3),
      roughness: flat(0.2),
      brightness: flat(0.5),
      tension: noted ? curves.tension : flat(0),
      pitchClarity: noted ? curves.pitchClarity : flat(0),
    },
  };
}
