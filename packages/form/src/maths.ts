export type Vec3 = [number, number, number];

export const TAU = Math.PI * 2;
export const clamp = (x: number, low = 0, high = 1): number => Math.min(high, Math.max(low, x));
export const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
/** Places x between a and b on a 0 to 1 scale. */
export const span = (x: number, a: number, b: number): number => clamp((x - a) / (b - a));
export const ease = (x: number): number => x * x * (3 - 2 * x);
/** Different machines can disagree in the last digits of sin and cos. Rounding hides that. */
export const round = (x: number): number => Math.round(x * 1e5) / 1e5;

export const add = (a: Vec3, b: Vec3, scale = 1): Vec3 => [
  a[0] + b[0] * scale,
  a[1] + b[1] * scale,
  a[2] + b[2] * scale,
];
export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const unit = (a: Vec3): Vec3 => {
  const length = Math.hypot(...a) || 1;
  return [a[0] / length, a[1] / length, a[2] / length];
};
/** Turns a around a unit axis. */
export const turn = (a: Vec3, axis: Vec3, angle: number): Vec3 => {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const k = dot(axis, a) * (1 - c);
  const x = cross(axis, a);
  return [
    a[0] * c + x[0] * s + axis[0] * k,
    a[1] * c + x[1] * s + axis[1] * k,
    a[2] * c + x[2] * s + axis[2] * k,
  ];
};

/** A small seeded generator (mulberry32), started from a hash of the text. */
export function random(seed: string): () => number {
  let state = 2166136261;
  for (const letter of seed) state = Math.imul(state ^ letter.codePointAt(0)!, 16777619);
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Reads a list at a position from 0 to 1, blending neighbours. */
export function sample(values: ArrayLike<number>, at: number): number {
  const last = values.length - 1;
  if (last <= 0) return values[0] ?? 0;
  const x = clamp(at) * last;
  const i = Math.min(last - 1, Math.floor(x));
  return mix(values[i]!, values[i + 1]!, x - i);
}

/** Stretches a list to a new length, then softens it. Width is a share of the whole list. */
export function smooth(values: ArrayLike<number>, length: number, width: number): Float64Array {
  let current = new Float64Array(length);
  for (let i = 0; i < length; i++) current[i] = sample(values, i / (length - 1));
  // Three box passes are very close to a Gaussian, at a cost that ignores the width.
  const radius = Math.round((width * length) / 2);
  if (radius < 1) return current;
  for (let pass = 0; pass < 3; pass++) {
    const next = new Float64Array(length);
    const at = (i: number) => current[clamp(i, 0, length - 1)]!;
    let sum = 0;
    for (let i = -radius; i <= radius; i++) sum += at(i);
    for (let i = 0; i < length; i++) {
      next[i] = sum / (radius * 2 + 1);
      sum += at(i + radius + 1) - at(i - radius);
    }
    current = next;
  }
  return current;
}

/** Reads a line of points at a position from 0 to 1. */
export function sampleVec(list: Vec3[], u: number): Vec3 {
  if (list.length === 1) return list[0]!;
  const x = clamp(u) * (list.length - 1);
  const i = Math.min(list.length - 2, Math.floor(x));
  const a = list[i]!;
  return add(a, sub(list[i + 1]!, a), x - i);
}
