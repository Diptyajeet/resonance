import type { Analysis } from '@resonance/shared';
import { clamp, span } from './maths.ts';
import { FAMILIES, type Family } from './types.ts';

/** How well a track suits each family. The highest score wins. */
export function familyScores(analysis: Analysis): Record<Family, number> {
  const { rhythm, stems, timbre, curves } = analysis;
  const pulse = rhythm.clear ? rhythm.tempoConfidence : 0;
  const fast = rhythm.clear ? span(rhythm.tempo, 80, 145) : 0;
  const hits = span(stems.percussive, 0.05, 0.3);
  const bright = span(timbre.brightness, 0.3, 0.6);
  const strikes = curves.onset.filter(
    (v, i) => v > 0.12 && v >= (curves.onset[i - 1] ?? 0) && v > (curves.onset[i + 1] ?? 0),
  ).length;
  const busy = span(strikes / analysis.source.duration, 0.8, 3.2);
  const mass = curves.low.reduce((sum, v) => sum + v, 0) / curves.low.length;
  return {
    ribbon: 0.73 + 0.25 * pulse - Math.abs(fast - 0.45) * 0.6 - Math.abs(hits - 0.4) * 0.3,
    bloom: 0.75 - 0.7 * fast - 0.5 * hits - 0.25 * busy,
    monolith: 0.25 + 0.6 * hits + 0.45 * clamp(mass * 1.4) - 0.45 * bright,
    swarm: 0.05 + 0.5 * busy + 0.4 * bright + 0.25 * fast - 0.25 * hits,
  };
}

export function chooseFamily(analysis: Analysis): Family {
  const scores = familyScores(analysis);
  return FAMILIES.reduce((best, family) => (scores[family] > scores[best] ? family : best));
}
