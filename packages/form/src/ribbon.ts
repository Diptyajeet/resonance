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
  smooth,
  span,
  sub,
  turn,
  unit,
  type Vec3,
} from './maths.ts';
import { BOUND_RADIUS, type Mesh } from './types.ts';

const TAU = Math.PI * 2;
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

/** Section values as a stepped curve, softened so the ribbon flows from one to the next. */
function bySection(analysis: Analysis, pick: (index: number) => number): Float64Array {
  const { sections } = analysis.structure;
  const { duration } = analysis.source;
  const steps = Array.from({ length: STEPS }, (_, i) => {
    const time = (i / (STEPS - 1)) * duration;
    const found = sections.findIndex((s) => time < s.end);
    return pick(found < 0 ? sections.length - 1 : found);
  });
  return smooth(steps, STEPS, 0.07);
}

function buildLine(analysis: Analysis, seed: string): Line {
  const { curves, rhythm, structure, stems, source } = analysis;
  const roll = random(seed);
  const start = roll() * TAU;

  const level = bySection(analysis, (i) => structure.sections[i]!.energy);
  const low = Math.min(...level);
  const high = Math.max(...level);
  const contrast = Math.max(high - low, 0.12);
  const force = level.map((v) => (v - low) / contrast);

  // Sections that sound alike lean the same way, so a returning chorus is visible.
  const groups = Math.max(...structure.sections.map((s) => s.group)) + 1;
  const leans = Array.from({ length: groups }, (_, g) => (g / groups) * TAU);
  const leanX = bySection(analysis, (i) => Math.cos(leans[structure.sections[i]!.group]!));
  const leanZ = bySection(analysis, (i) => Math.sin(leans[structure.sections[i]!.group]!));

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

function sampleVec(list: Vec3[], u: number): Vec3 {
  const x = u * (list.length - 1);
  const i = Math.min(list.length - 2, Math.floor(x));
  const a = list[i]!;
  return add(a, sub(list[i + 1]!, a), x - i);
}

function skin(line: Line, detail: (typeof DETAIL)[number]): Mesh {
  const { along, around, ridges } = detail;
  const count = along * around + 2;
  const mesh: Mesh = {
    positions: new Float32Array(count * 3),
    normals: new Float32Array(count * 3),
    colours: new Float32Array(count * 3),
    time: new Float32Array(count),
    depth: new Float32Array(count),
    index: new Uint32Array((along - 1) * around * 6 + around * 6),
  };
  const colourAt = (u: number): Vec3 => {
    const i = Math.round(u * (STEPS - 1)) * 3;
    return [line.colour[i]!, line.colour[i + 1]!, line.colour[i + 2]!];
  };

  const put = (vertex: number, p: Vec3, u: number, depth: number) => {
    mesh.positions.set(p.map(round), vertex * 3);
    mesh.colours.set(colourAt(u).map(round), vertex * 3);
    mesh.time[vertex] = round(u);
    mesh.depth[vertex] = round(depth);
  };

  for (let i = 0; i < along; i++) {
    const u = i / (along - 1);
    const centre = sampleVec(line.points, u);
    const across = unit(sampleVec(line.across, u));
    const face = unit(sampleVec(line.face, u));
    const width = sample(line.width, u);
    const thick = sample(line.thickness, u);
    const ridge = ridges ? sample(line.ridge, u) : 0;
    for (let j = 0; j < around; j++) {
      const angle = (j / around) * TAU;
      const c = Math.cos(angle);
      const s = Math.sin(angle);
      // A softened rectangle: broad faces that catch the light and round, solid edges.
      const x = Math.sign(c) * Math.abs(c) ** 0.72;
      const y = Math.sign(s) * Math.abs(s) ** 0.72;
      const swell = 1 + ridge * 0.85 * (1 - 0.45 * x * x);
      const cup = (x * x - 0.4) * width * 0.16;
      let p = add(centre, across, x * width * (1 + ridge * 0.035));
      p = add(p, face, y * thick * swell + cup);
      put(i * around + j, p, u, thick * swell * Math.sqrt(Math.max(0.04, 1 - x * x * 0.9)));
    }
  }
  const capA = along * around;
  put(capA, sampleVec(line.points, 0), 0, 0);
  put(capA + 1, sampleVec(line.points, 1), 1, 0);

  let k = 0;
  const triangle = (a: number, b: number, c: number) => {
    mesh.index[k++] = a;
    mesh.index[k++] = b;
    mesh.index[k++] = c;
  };
  for (let i = 0; i < along - 1; i++) {
    for (let j = 0; j < around; j++) {
      const next = (j + 1) % around;
      const a = i * around + j;
      const b = i * around + next;
      triangle(a, a + around, b);
      triangle(b, a + around, b + around);
    }
  }
  const last = (along - 1) * around;
  for (let j = 0; j < around; j++) {
    const next = (j + 1) % around;
    triangle(capA, j, next);
    triangle(capA + 1, last + next, last + j);
  }
  addNormals(mesh);
  return mesh;
}

/** Averages the face directions around each vertex, larger faces counting for more. */
export function addNormals(mesh: Mesh): void {
  const { positions: p, normals: n, index } = mesh;
  n.fill(0);
  const at = (v: number): Vec3 => [p[v * 3]!, p[v * 3 + 1]!, p[v * 3 + 2]!];
  for (let t = 0; t < index.length; t += 3) {
    const a = at(index[t]!);
    const normal = cross(sub(at(index[t + 1]!), a), sub(at(index[t + 2]!), a));
    for (let k = 0; k < 3; k++) {
      const v = index[t + k]! * 3;
      n[v]! += normal[0];
      n[v + 1]! += normal[1];
      n[v + 2]! += normal[2];
    }
  }
  for (let v = 0; v < n.length; v += 3) {
    n.set(unit([n[v]!, n[v + 1]!, n[v + 2]!]).map(round), v);
  }
}

export function ribbon(analysis: Analysis, seed: string): { levels: Mesh[]; path: Float32Array } {
  const line = buildLine(analysis, seed);
  const path = new Float32Array(256 * 3);
  for (let i = 0; i < 256; i++) path.set(sampleVec(line.points, i / 255).map(round), i * 3);
  return { levels: DETAIL.map((detail) => skin(line, detail)), path };
}
