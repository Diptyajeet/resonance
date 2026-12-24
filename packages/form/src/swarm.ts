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
  sampleVec,
  smooth,
  span,
  sub,
  TAU,
  turn,
  unit,
  type Vec3,
} from './maths.ts';
import { Builder, fitTo, sweep, type Ring } from './mesh.ts';
import { force as forceOf } from './music.ts';
import { PATH_STEPS, type Shape } from './types.ts';

const STEPS = 1200;
const LINE = 400;
const MOST = 640;
const FEWEST = 130;

interface Blade {
  time: number;
  centre: Vec3;
  along: Vec3;
  across: Vec3;
  length: number;
}

/** Moments where a new sound strikes, strongest first when there are too many. */
function strikes(analysis: Analysis): { at: number; strength: number }[] {
  const { onset } = analysis.curves;
  const last = Math.max(1, onset.length - 1);
  const found: { at: number; strength: number }[] = [];
  onset.forEach((value, i) => {
    const before = onset[i - 1] ?? 0;
    const after = onset[i + 1] ?? 0;
    if (value > 0.04 && value >= before && value > after) {
      found.push({ at: i / last, strength: value });
    }
  });
  const kept = found.sort((a, b) => b.strength - a.strength || a.at - b.at).slice(0, MOST);
  // Music with few attacks still needs a body: fill in evenly with small, quiet blades.
  for (let i = kept.length; i < FEWEST; i++) {
    kept.push({ at: ((i * 0.6180339887) % 1) * 0.98 + 0.01, strength: 0.12 });
  }
  return kept.sort((a, b) => a.at - b.at);
}

/** The line the swarm follows: one long banking turn, tighter for faster music. */
function flight(analysis: Analysis, seed: string): Vec3[] {
  const { rhythm } = analysis;
  const start = random(seed)() * TAU;
  const tempo = rhythm.clear ? rhythm.tempo : 60;
  const sweepAngle = mix(0.7, 1.3, span(tempo, 60, 160)) * TAU;
  const force = forceOf(analysis, LINE, 0.14);
  return Array.from({ length: LINE }, (_, i) => {
    const u = i / (LINE - 1);
    const angle = start + u * sweepAngle;
    const reach = mix(1.05, 0.62, u);
    // Strong sections climb, quiet ones glide.
    const climb = mix(-0.55, 0.45, u) + (force[i]! - 0.5) * 0.5;
    return [Math.cos(angle) * reach, climb, Math.sin(angle) * reach];
  });
}

/** Time flows along a school of blades, one for each sound that strikes. */
export function swarm(analysis: Analysis, seed: string): Shape {
  const line = flight(analysis, seed);
  const force = forceOf(analysis, STEPS, 0.05);
  const bass = smooth(analysis.curves.low, STEPS, 0.03);
  const tension = smooth(analysis.curves.tension, STEPS, 0.02);
  const next = random(`${seed}/blades`);
  const blades = strikes(analysis).map(({ at, strength }, i): Blade => {
    const ahead = sub(sampleVec(line, at + 0.01), sampleVec(line, at - 0.01));
    const along = unit(ahead);
    const side = unit(cross(along, [0, 1, 0]));
    const up = cross(side, along);
    // A sunflower spread fills the section of the school evenly, never in clumps.
    const angle = i * 2.399963;
    const ends = Math.sin(Math.PI * clamp(at * 0.96 + 0.02)) ** 0.5;
    const spread = mix(0.12, 0.5, sample(force, at)) * ends;
    const reach = spread * Math.sqrt((i * 0.6180339887) % 1);
    const centre = add(
      add(sampleVec(line, at), side, Math.cos(angle) * reach),
      up,
      Math.sin(angle) * reach * 0.8,
    );
    // Consonant music flies in line. Tension scatters the headings.
    const stray = sample(tension, at) * 1.1;
    const heading = turn(turn(along, up, (next() - 0.5) * stray), side, (next() - 0.5) * stray);
    return {
      time: at,
      centre,
      along: heading,
      across: unit(cross(heading, turn(up, along, (next() - 0.5) * 1.2))),
      length: mix(0.085, 0.3, strength ** 0.8),
    };
  });

  const colours = colourAlong(analysis, STEPS);
  const blade = (builder: Builder, item: Blade, along: number, around: number) => {
    const face = cross(item.across, item.along);
    const thick = item.length * mix(0.07, 0.15, sample(bass, item.time));
    const rings: Ring[] = [];
    for (let i = 0; i < along; i++) {
      const s = i / (along - 1);
      // A leaf outline: full near the front, drawn out behind.
      const outline = Math.sin(Math.PI * clamp(s ** 1.5, 0.015, 0.985)) ** 0.9;
      rings.push({
        centre: add(
          add(item.centre, item.along, (s - 0.5) * item.length * 2),
          face,
          Math.sin(Math.PI * s) * item.length * 0.16,
        ),
        across: item.across,
        face,
        time: item.time,
        width: item.length * 0.3 * outline,
        thick: (x) => thick * outline * (1 - 0.55 * Math.abs(x)),
        lift: () => 0,
      });
    }
    sweep(builder, rings, around);
  };
  const wire = (builder: Builder, along: number, around: number) => {
    const rings = Array.from({ length: along }, (_, i): Ring => {
      const u = i / (along - 1);
      const ahead = unit(sub(sampleVec(line, u + 0.005), sampleVec(line, u - 0.005)));
      const across = unit(cross(ahead, [0, 1, 0]));
      return {
        centre: sampleVec(line, u),
        across,
        face: cross(across, ahead),
        time: u,
        width: 0.0075,
        thick: () => 0.0075,
        lift: () => 0,
      };
    });
    sweep(builder, rings, around);
  };

  const full = new Builder(colours);
  blades.forEach((item) => blade(full, item, 9, 10));
  wire(full, 240, 6);
  const middle = new Builder(colours);
  const some = Math.ceil(blades.length / 440);
  blades.forEach((item, i) => i % some === 0 && blade(middle, item, 3, 3));
  wire(middle, 60, 3);
  const far = new Builder(colours);
  const few = Math.ceil(blades.length / 50);
  blades.forEach(
    (item, i) => i % few === 0 && blade(far, { ...item, length: item.length * 1.6 }, 3, 3),
  );

  const levels = [full, middle, far];
  const fit = fitTo(levels);
  const path = new Float32Array(PATH_STEPS * 3);
  for (let i = 0; i < PATH_STEPS; i++) {
    path.set(fit.apply(sampleVec(line, i / (PATH_STEPS - 1))).map(round), i * 3);
  }
  return {
    levels: levels.map((builder) => builder.finish(fit)),
    path,
    scrub: 'path',
    stand: 'pin',
    words: {
      peak: 'Fullest part of the swarm',
      beat: 'Blades',
      bass: 'Thickness of the blades',
      tension: 'Scattered headings',
    },
  };
}
