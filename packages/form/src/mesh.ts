import { add, cross, round, sub, TAU, unit, type Vec3 } from './maths.ts';
import { BOUND_RADIUS, type Mesh } from './types.ts';

/** One cross-section of a swept solid. */
export interface Ring {
  centre: Vec3;
  /** Across the width. */
  across: Vec3;
  /** Out of the broad face. */
  face: Vec3;
  time: number;
  width: number;
  /** Half thickness, where x runs from -1 to 1 across the width. */
  thick: (x: number) => number;
  /** Bend of the whole section out of its plane. */
  lift: (x: number) => number;
}

/** Collects vertices and triangles, then packs them. */
export class Builder {
  private positions: number[] = [];
  private times: number[] = [];
  private depths: number[] = [];
  private index: number[] = [];
  /** Linear RGB along the track. */
  private colours: Float64Array;

  constructor(colours: Float64Array) {
    this.colours = colours;
  }

  point(at: Vec3, time: number, depth: number): number {
    this.positions.push(at[0], at[1], at[2]);
    this.times.push(time);
    this.depths.push(depth);
    return this.times.length - 1;
  }

  triangle(a: number, b: number, c: number): void {
    this.index.push(a, b, c);
  }

  /** Middle of the box around every vertex. */
  middle(): Vec3 {
    const low: Vec3 = [Infinity, Infinity, Infinity];
    const high: Vec3 = [-Infinity, -Infinity, -Infinity];
    this.positions.forEach((v, i) => {
      low[i % 3] = Math.min(low[i % 3]!, v);
      high[i % 3] = Math.max(high[i % 3]!, v);
    });
    return low.map((v, i) => (v + high[i]!) / 2) as Vec3;
  }

  /** Farthest vertex from a centre. */
  reach(centre: Vec3): number {
    let radius = 1e-6;
    for (let i = 0; i < this.positions.length; i += 3) {
      const p = this.positions.slice(i, i + 3) as Vec3;
      radius = Math.max(radius, Math.hypot(...sub(p, centre)));
    }
    return radius;
  }

  finish(fit?: Fit): Mesh {
    const count = this.times.length;
    const mesh: Mesh = {
      positions: new Float32Array(count * 3),
      normals: new Float32Array(count * 3),
      colours: new Float32Array(count * 3),
      time: new Float32Array(count),
      depth: new Float32Array(count),
      index: new Uint32Array(this.index),
    };
    const steps = this.colours.length / 3;
    const scale = fit?.scale ?? 1;
    for (let v = 0; v < count; v++) {
      const at = this.positions.slice(v * 3, v * 3 + 3) as Vec3;
      mesh.positions.set((fit ? fit.apply(at) : at).map(round), v * 3);
      const c = Math.round(this.times[v]! * (steps - 1)) * 3;
      mesh.colours.set(Array.from(this.colours.subarray(c, c + 3), round), v * 3);
      mesh.time[v] = round(this.times[v]!);
      mesh.depth[v] = round(this.depths[v]! * scale);
    }
    addNormals(mesh);
    return mesh;
  }
}

export interface Fit {
  scale: number;
  apply: (p: Vec3) => Vec3;
}

/** Centres and scales so that every level of detail fits the shared bound. */
export function fitTo(levels: Builder[], centre = levels[0]!.middle()): Fit {
  // Simpler levels leave out grooves and can be the largest, so all of them count.
  const radius = Math.max(...levels.map((level) => level.reach(centre)));
  const scale = (BOUND_RADIUS * 0.998) / radius;
  return { scale, apply: (p) => sub(p, centre).map((v) => v * scale) as Vec3 };
}

/** Joins cross-sections into one closed solid with a softened rectangular profile. */
export function sweep(builder: Builder, rings: Ring[], around: number): void {
  let first = -1;
  for (const { centre, across, face, time, width, thick, lift } of rings) {
    for (let j = 0; j < around; j++) {
      const angle = (j / around) * TAU;
      const c = Math.cos(angle);
      const s = Math.sin(angle);
      // Broad faces that catch the light and round, solid edges.
      const x = Math.sign(c) * Math.abs(c) ** 0.72;
      const y = Math.sign(s) * Math.abs(s) ** 0.72;
      const half = thick(x);
      const p = add(add(centre, across, x * width), face, y * half + lift(x));
      const id = builder.point(p, time, half * Math.sqrt(Math.max(0.04, 1 - x * x * 0.9)));
      if (first < 0) first = id;
    }
  }
  const start = rings[0]!;
  const end = rings.at(-1)!;
  const capA = builder.point(start.centre, start.time, 0);
  const capB = builder.point(end.centre, end.time, 0);
  const last = first + (rings.length - 1) * around;
  for (let j = 0; j < around; j++) {
    const next = (j + 1) % around;
    for (let row = first; row < last; row += around) {
      builder.triangle(row + j, row + around + j, row + next);
      builder.triangle(row + next, row + around + j, row + around + next);
    }
    builder.triangle(capA, first + j, first + next);
    builder.triangle(capB, last + next, last + j);
  }
}

/** Averages the face directions around each vertex, larger faces counting for more. */
export function addNormals(mesh: Mesh): void {
  const { positions: p, normals: n, index } = mesh;
  const sums = new Float64Array(n.length);
  const at = (v: number): Vec3 => [p[v * 3]!, p[v * 3 + 1]!, p[v * 3 + 2]!];
  for (let t = 0; t < index.length; t += 3) {
    const a = at(index[t]!);
    const normal = cross(sub(at(index[t + 1]!), a), sub(at(index[t + 2]!), a));
    for (let k = 0; k < 3; k++) {
      const v = index[t + k]! * 3;
      sums[v]! += normal[0];
      sums[v + 1]! += normal[1];
      sums[v + 2]! += normal[2];
    }
  }
  for (let v = 0; v < n.length; v += 3) {
    n.set(unit([sums[v]!, sums[v + 1]!, sums[v + 2]!]).map(round), v);
  }
}
