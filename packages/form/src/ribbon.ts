import type { Analysis } from '@resonance/shared';
import { colourAlong } from './colour.ts';
import {
  add,
  clamp,
  cross,
  dot,
  ease,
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
import { Builder, sweep, type Ring } from './mesh.ts';
import { bySection, force as forceOf } from './music.ts';
import { BOUND_RADIUS, PATH_STEPS, type Mesh, type Shape } from './types.ts';

/** Steps along the centre line. Every level of detail reads from the same line. */
const STEPS = 2400;
const DETAIL = [
  { along: 2400, around: 28, ridges: true },
  { along: 360, around: 12, ridges: false },
  { along: 80, around: 6, ridges: false },
] as const;

interface Line {
  points: Vec3[];
  /** Across the width of the ribbon. */
  across: Vec3[];
  /** Out of its face. */
  face: Vec3[];
  width: Float64Array;
  thickness: Float64Array;
  ridge: Float64Array;
  colour: Float64Array;
}

function buildLine(analysis: Analysis, seed: string): Line {
  const { curves, rhythm, structure, stems, source } = analysis;
  const roll = random(seed);
  const start = roll() * TAU;

  const force = forceOf(analysis, STEPS, 0.07);

  // Sections that sound alike lean the same way, so a returning chorus is visible.
  const groups = Math.max(...structure.sections.map((s) => s.group)) + 1;
  const leans = Array.from({ length: groups }, (_, g) => (g / groups) * TAU);
  const leanX = bySection(analysis, STEPS, 0.07, (i) =>
    Math.cos(leans[structure.sections[i]!.group]!),
  );
  const leanZ = bySection(analysis, STEPS, 0.07, (i) =>
    Math.sin(leans[structure.sections[i]!.group]!),
  );

  // Tempo sets how many times the ribbon turns. Without a clear pulse it takes one slow sweep.
  const tempo = rhythm.clear ? rhythm.tempo : 60;
  const turns = mix(1.25, 4.2, span(tempo, 60, 170));
  const rise = mix(1.5, 1.05, span(tempo, 60, 170));
  const hits = stems.percussive;
  const tension = smooth(curves.tension, STEPS, 0.05);
  const energy = smooth(curves.energy, STEPS, 0.02);
  const bass = smooth(curves.low, STEPS, 0.05);

  const points: Vec3[] = [];
  for (let i = 0; i < STEPS; i++) {
    const u = i / (STEPS - 1);
    const angle = start + u * turns * TAU;
    const reach = mix(0.34, 1, force[i]!);
    // Loops stand up when the music pushes and lie down when it rests.
    const tilt = mix(0.35, 1.05, force[i]!);
    const axis = unit([leanZ[i]!, 0, -leanX[i]!]);
    const flat: Vec3 = [Math.cos(angle) * reach, 0, Math.sin(angle) * reach];
    const p = turn(flat, axis, tilt);
    points.push([p[0] + leanX[i]! * 0.22, p[1] + (u - 0.5) * rise, p[2] + leanZ[i]! * 0.22]);
  }

  // Carry a frame along the line without letting it spin, then add the twist on purpose.
  const face: Vec3[] = [];
  const across: Vec3[] = [];
  let out: Vec3 = unit([points[0]![0], 0, points[0]![2]]);
  let twist = 0;
  for (let i = 0; i < STEPS; i++) {
    const along = unit(sub(points[Math.min(i + 1, STEPS - 1)]!, points[Math.max(i - 1, 0)]!));
    out = unit(add(out, along, -dot(out, along)));
    twist += ((tension[i]! - 0.25) * TAU * 1.6) / STEPS;
    const facing = turn(out, along, twist);
    face.push(facing);
    across.push(cross(along, facing));
  }

  const width = new Float64Array(STEPS);
  const thickness = new Float64Array(STEPS);
  for (let i = 0; i < STEPS; i++) {
    const u = i / (STEPS - 1);
    const end = ease(clamp(Math.min(u, 1 - u) / 0.05));
    width[i] = mix(0.05, 0.36, force[i]! * 0.75 + energy[i]! * 0.25) * mix(0.25, 1, end);
    thickness[i] = mix(0.022, 0.06, bass[i]!) * mix(0.5, 1, end);
  }

  // One ridge across the ribbon for every beat, as tall as the hit was strong.
  const ridge = new Float64Array(STEPS);
  if (rhythm.clear) {
    const gap = (60 / rhythm.tempo / source.duration) * (STEPS - 1);
    const spread = Math.max(1.3, gap * 0.17);
    rhythm.beats.forEach((time, b) => {
      const centre = (time / source.duration) * (STEPS - 1);
      const height = rhythm.beatStrength[b]! * mix(0.35, 1, span(hits, 0.05, 0.3));
      const reach = Math.ceil(spread * 3);
      for (let i = Math.ceil(centre - reach); i <= centre + reach; i++) {
        if (i < 0 || i >= STEPS) continue;
        const bump = height * Math.exp(-0.5 * ((i - centre) / spread) ** 2);
        ridge[i] = Math.max(ridge[i]!, bump);
      }
    });
  }

  // Centre and scale so the finished surface fits the shared bound.
  const centre: Vec3 = [0, 0, 0];
  for (let axis = 0; axis < 3; axis++) {
    const values = points.map((p) => p[axis]!);
    centre[axis] = (Math.min(...values) + Math.max(...values)) / 2;
  }
  let radius = 0;
  points.forEach((p, i) => {
    const reach = Math.hypot(...sub(p, centre)) + Math.hypot(width[i]!, thickness[i]! * 2.6);
    radius = Math.max(radius, reach);
  });
  const scale = (BOUND_RADIUS * 0.998) / radius;
  return {
    points: points.map((p) => sub(p, centre).map((v) => v * scale) as Vec3),
    across,
    face,
    width: width.map((v) => v * scale),
    thickness: thickness.map((v) => v * scale),
    ridge,
    colour: colourAlong(analysis, STEPS),
  };
}

function skin(line: Line, { along, around, ridges }: (typeof DETAIL)[number]): Mesh {
  const builder = new Builder(line.colour);
  const rings: Ring[] = [];
  for (let i = 0; i < along; i++) {
    const u = i / (along - 1);
    const width = sample(line.width, u);
    const thick = sample(line.thickness, u);
    const ridge = ridges ? sample(line.ridge, u) : 0;
    rings.push({
      centre: sampleVec(line.points, u),
      across: unit(sampleVec(line.across, u)),
      face: unit(sampleVec(line.face, u)),
      time: u,
      width: width * (1 + ridge * 0.035),
      thick: (x) => thick * (1 + ridge * 0.85 * (1 - 0.45 * x * x)),
      lift: (x) => (x * x - 0.4) * width * 0.16,
    });
  }
  sweep(builder, rings, around);
  return builder.finish();
}

export function ribbon(analysis: Analysis, seed: string): Shape {
  const line = buildLine(analysis, seed);
  const path = new Float32Array(PATH_STEPS * 3);
  for (let i = 0; i < PATH_STEPS; i++) {
    path.set(sampleVec(line.points, i / (PATH_STEPS - 1)).map(round), i * 3);
  }
  return {
    levels: DETAIL.map((detail) => skin(line, detail)),
    path,
    scrub: 'path',
    stand: 'pin',
    words: {
      peak: 'Widest loop',
      beat: 'Ridges',
      bass: 'Thickness',
      tension: 'Twist',
    },
  };
}
