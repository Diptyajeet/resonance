import type { Analysis } from '@resonance/shared';
import { colourWord, colourAlong } from './colour.ts';
import type { Feature, Shape } from './types.ts';

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Labels for "Read the form". Each one names a measurement, and says so when it is unsure. */
export function explain(analysis: Analysis, { path, words }: Shape): Feature[] {
  const { structure, rhythm, harmony, curves, source } = analysis;
  const point = (time: number): Feature['point'] => {
    const i = Math.round(time * (path.length / 3 - 1)) * 3;
    return [path[i]!, path[i + 1]!, path[i + 2]!];
  };
  const make = (id: string, title: string, cause: string, time: number): Feature => ({
    id,
    title,
    cause,
    time,
    point: point(time),
  });
  /** The strongest value away from the ends, where labels would crowd the edge. */
  const highest = (values: number[]): number => {
    let best = Math.floor(values.length / 2);
    values.forEach((value, i) => {
      const inside = i > values.length * 0.06 && i < values.length * 0.94;
      if (inside && value > values[best]!) best = i;
    });
    return best / Math.max(1, values.length - 1);
  };

  const peak = structure.sections[structure.peak]!;
  const same = structure.sections.filter((section) => section.group === peak.group).length;
  const features = [
    make(
      'peak',
      words.peak,
      same > 1
        ? `The strongest section. It comes ${count(same, 'time')}, as a chorus does`
        : 'The strongest section. It comes once',
      (peak.start + peak.end) / 2 / source.duration,
    ),
  ];

  if (words.beat === 'Blades') {
    const time = highest(curves.onset);
    features.push(
      make('beat', words.beat, 'One for each sound that strikes. Louder is longer', time),
    );
  } else if (rhythm.clear) {
    const inside = rhythm.beats
      .map((time, i) => ({ time: time / source.duration, strength: rhythm.beatStrength[i]! }))
      .filter(({ time }) => time > 0.08 && time < 0.92);
    const best = inside.sort((a, b) => b.strength - a.strength || a.time - b.time)[0];
    if (best) {
      const each = words.every ? `every ${words.every} beats` : 'each beat';
      const cause = `One for ${each}, at ${rhythm.tempo} BPM. This is the strongest`;
      features.push(make('beat', words.beat, cause, best.time));
    }
  }

  const clearest = highest(curves.pitchClarity);
  const colours = colourAlong(analysis, 256);
  const c = Math.round(clearest * 255) * 3;
  const name = colourWord(colours[c]!, colours[c + 1]!, colours[c + 2]!);
  features.push(
    make(
      'colour',
      name,
      harmony.key.clear
        ? `The colour of these notes. The track is in ${harmony.key.label}`
        : 'The colour of these notes. The key is unclear, so no key is named',
      clearest,
    ),
    make(
      'bass',
      words.bass,
      'More bass, more mass. This is the deepest point',
      highest(curves.low),
    ),
  );
  if (words.tension !== 'Which sides stand out') {
    features.push(
      make('tension', words.tension, 'Notes that stray from the key', highest(curves.tension)),
    );
  } else {
    const time = (structure.sections[0]!.start + structure.sections[0]!.end) / 2 / source.duration;
    features.push(make('notes', words.tension, 'Each of the twelve sides is one note', time));
  }
  return features;
}
