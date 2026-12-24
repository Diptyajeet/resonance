import type { Analysis } from '@resonance/shared';
import { colourAlong } from './colour.ts';
import {
  add,
  clamp,
  cross,
  mix,
  random,
  round,
  sample,
  smooth,
  TAU,
  unit,
  type Vec3,
} from './maths.ts';
import { Builder, fitTo, sweep, type Ring } from './mesh.ts';
import { beatsOf, force as forceOf } from './music.ts';
import { PATH_STEPS, type Shape } from './types.ts';

const STEPS = 1200;
const GOLDEN = Math.PI * (3 - Math.sqrt(5));
const DETAIL = [
  { along: 30, around: 26, every: 1 },
  { along: 8, around: 8, every: 1 },
  { along: 4, around: 4, every: 2 },
] as const;

interface Petal {
  time: number;
  azimuth: number;
  /** Angle above the horizon at the root. */
  lift: number;
  length: number;
  width: number;
  thick: number;
  curl: number;
  /** Strength of up to four beats, drawn as ribs. */
  ribs: number[];
  root: number;
}

function petalsOf(analysis: Analysis, seed: string): Petal[] {
  const beats = beatsOf(analysis);
  const { duration } = analysis.source;
  // One petal for each bar of four. Long tracks give several bars to a petal.
  const bars = beats.length >= 48 ? beats.length / 4 : duration / 2.5;
  let count = Math.round(bars);
  while (count > 62) count = Math.ceil(count / 2);
  count = Math.max(14, count);

  const force = forceOf(analysis, STEPS, 0.03);
  const energy = smooth(analysis.curves.energy, STEPS, 0.02);
  const bass = smooth(analysis.curves.low, STEPS, 0.03);
  const tension = smooth(analysis.curves.tension, STEPS, 0.03);
  const start = random(seed)() * TAU;
  return Array.from({ length: count }, (_, i) => {
    const from = i / count;
    const time = (i + 0.5) / count;
    const push = sample(force, time) * 0.75 + sample(energy, time) * 0.25;
    const inside = beats.filter((beat) => beat.at >= from && beat.at < from + 1 / count);
    const size = Math.max(1, Math.ceil(inside.length / 4));
    const ribs = [0, 1, 2, 3].map((k) =>
      Math.max(0, ...inside.slice(k * size, (k + 1) * size).map((beat) => beat.strength)),
    );
    return {
      time,
      azimuth: start + i * GOLDEN,
      lift: mix(1.45, -0.12, time ** 0.8) - push * 0.18,
      length: mix(0.32, 1, push) * mix(0.62, 1, time ** 0.6),
      width: mix(0.13, 0.25, push) * mix(0.7, 1.15, time),
      thick: mix(0.012, 0.034, sample(bass, time)),
      curl: mix(1.5, -0.9, clamp(sample(tension, time) * 1.7)),
      ribs,
      root: mix(0.02, 0.1, time),
    };
  });
}

function rings(petal: Petal, along: number): Ring[] {
  const out: Vec3 = [Math.cos(petal.azimuth), 0, Math.sin(petal.azimuth)];
  const across: Vec3 = [out[2], 0, -out[0]];
  let at: Vec3 = add([0, petal.lift * 0.09, 0], out, petal.root);
  const list: Ring[] = [];
  const step = petal.length / (along - 1);
  for (let i = 0; i < along; i++) {
    const s = i / (along - 1);
    const angle = petal.lift + petal.curl * s * s;
    const forward: Vec3 = [out[0] * Math.cos(angle), Math.sin(angle), out[2] * Math.cos(angle)];
    if (i > 0) at = add(at, forward, step);
    // Narrow at the root, broad past the middle, closing to a blunt tip.
    const outline = Math.sin(Math.PI * mix(0.06, 0.995, s ** 0.8)) ** 0.75;
    const fade = Math.sin(Math.PI * clamp(s * 0.95 + 0.05)) ** 0.6;
    const width = petal.width * outline;
    list.push({
      centre: at,
      across,
      face: unit(cross(across, forward)),
      time: petal.time,
      width,
      thick: (x) => {
        // Four ribs run up the petal, one for each beat of its bar.
        const place = clamp((x + 1) / 2, 0, 0.999) * 4;
        const k = Math.floor(place);
        const rib = Math.sin(Math.PI * (place - k)) ** 2 * petal.ribs[k]!;
        return petal.thick * mix(1, 0.45, s) * (1 + rib * 1.1 * fade);
      },
      lift: (x) => x * x * width * 0.42,
    });
  }
  return list;
}

/** Time starts at the heart and spreads outwards, one petal for each bar. */
export function bloom(analysis: Analysis, seed: string): Shape {
  const petals = petalsOf(analysis, seed);
  const colours = colourAlong(analysis, STEPS);
  const builders = DETAIL.map(({ along, around, every }) => {
    const builder = new Builder(colours);
    petals.forEach((petal, i) => {
      if (i % every === 0) sweep(builder, rings(petal, along), around);
    });
    return builder;
  });
  const fit = fitTo(builders);
  // Each moment points at the broad part of its petal.
  const path = new Float32Array(PATH_STEPS * 3);
  for (let i = 0; i < PATH_STEPS; i++) {
    const petal =
      petals[Math.min(petals.length - 1, Math.floor((i / PATH_STEPS) * petals.length))]!;
    path.set(fit.apply(rings(petal, 10)[6]!.centre).map(round), i * 3);
  }
  return {
    levels: builders.map((builder) => builder.finish(fit)),
    path,
    scrub: 'surface',
    stand: 'pin',
    words: {
      peak: 'Longest petals',
      beat: 'Ribs',
      bass: 'Thickness',
      tension: 'Curl',
    },
  };
}
