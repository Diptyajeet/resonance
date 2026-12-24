import type { Analysis } from '@resonance/shared';

/** The same numbers every time, so that a measurement can be repeated. */
export function dice(seed: number): () => number {
  let state = (seed * 2654435761) % 2147483647 || 1;
  return () => (state = (state * 48271) % 2147483647) / 2147483647;
}

const NOTES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
const unit = (x: number) => Math.min(1, Math.max(0, x));
const turned = (list: number[], by: number) => list.map((_, i) => list[(i - by + 12) % 12]!);

/**
 * A track that does not exist, made by blending the measurements of two real ones and changing
 * speed, key and dynamics. Only for filling a gallery in tests: there is no sound.
 */
export function variant(tracks: Analysis[], number: number): Analysis {
  const roll = dice(number + 1);
  const pick = () => tracks[Math.floor(roll() * tracks.length)]!;
  const [a, b] = [pick(), pick()];
  const share = roll() * 0.5;
  const speed = 0.72 + roll() * 0.62;
  const shift = Math.floor(roll() * 12);
  const contrast = 0.6 + roll() * 0.9;
  const backwards = roll() < 0.4;
  const size = a.curves.energy.length;
  const flip = <T>(list: T[]): T[] => (backwards ? [...list].reverse() : list);
  const blend = (name: 'energy' | 'onset' | 'low' | 'percussive' | 'brightness') => curve(name);
  function curve(name: Exclude<keyof Analysis['curves'], 'step'>): number[] {
    const other = b.curves[name];
    return flip(
      a.curves[name].map((value, i) => {
        const theirs = other[Math.floor((i / size) * other.length)]!;
        const mixed = value * (1 - share) + theirs * share;
        return unit(0.5 + (mixed - 0.5) * contrast);
      }),
    );
  }
  const { duration } = a.source;
  const time = (seconds: number) => (backwards ? duration - seconds : seconds) / speed;
  const sections = flip(a.structure.sections).map((section) => ({
    ...section,
    start: backwards ? time(section.end) : time(section.start),
    end: backwards ? time(section.start) : time(section.end),
    energy: unit(section.energy * (0.55 + roll() * 0.7)),
    chroma: turned(section.chroma, shift),
  }));
  const peak = sections.reduce(
    (best, { energy }, i) => (energy > sections[best]!.energy ? i : best),
    0,
  );
  const { key } = a.harmony;
  const tonic = (key.tonic + shift) % 12;
  const mixed = a.fingerprint.map(
    (value, i) => value * (1 - share) + b.fingerprint[i]! * share + (roll() - 0.5) * 0.06,
  );
  const length = Math.hypot(...mixed);
  let sha256 = '';
  while (sha256.length < 64) sha256 += Math.floor(roll() * 16).toString(16);
  return {
    ...a,
    source: { ...a.source, sha256, duration: duration / speed },
    rhythm: {
      ...a.rhythm,
      tempo: Math.round(a.rhythm.tempo * speed),
      beats: flip(a.rhythm.beats).map((beat) => Math.max(0, time(beat))),
      beatStrength: flip(a.rhythm.beatStrength),
    },
    harmony: {
      key: { ...key, tonic, label: key.clear ? `${NOTES[tonic]} ${key.mode}` : key.label },
      chroma: turned(a.harmony.chroma, shift),
    },
    timbre: {
      ...a.timbre,
      brightness: a.timbre.brightness * (1 - share) + b.timbre.brightness * share,
      roughness: a.timbre.roughness * (1 - share) + b.timbre.roughness * share,
    },
    structure: { ...a.structure, sections, peak },
    curves: {
      step: a.curves.step / speed,
      energy: blend('energy'),
      onset: blend('onset'),
      low: blend('low'),
      percussive: blend('percussive'),
      brightness: blend('brightness'),
      roughness: curve('roughness'),
      tension: curve('tension'),
      pitch: flip(a.curves.pitch).map((note) => (note + shift) % 12),
      pitchClarity: curve('pitchClarity'),
    },
    fingerprint: mixed.map((value) => value / length),
  };
}
