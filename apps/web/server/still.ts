import 'server-only';
import type { Form, Mesh } from '@resonance/form';
import sharp from 'sharp';
import type { Material } from '@/lib/materials';

/**
 * Draws a form without a graphics card, for places that cannot show 3D: lists, embeds and
 * browsers without WebGL. Simpler than the real materials, but the same form, colours and room.
 */

const SIZE = 640;
/** Drawn larger and scaled down, which smooths the edges. */
const DRAWN = SIZE * 1.5;
const FLOOR = -1.16;
/** Height of the camera's angle above the floor, as in the 3D view. */
const RISE = 0.13;
const SCALE = DRAWN / 2.75;
const MIDDLE = -0.12;

type Rgb = [number, number, number];

const clamp = (x: number) => Math.min(1, Math.max(0, x));
/** The curve of a film: keeps bright parts from turning flat white. */
const film = (x: number) => clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14));

/** Light that leaves the surface towards the viewer. */
function shade(kind: Material, tint: Rgb, n: Rgb, depth: number, at: Rgb): Rgb {
  const facing = Math.abs(n[2]);
  const edge = (1 - facing) ** 3;
  // One strong light above and in front, one narrow strip at the left, a glow behind.
  const key = Math.max(0, n[0] * 0.25 + n[1] * 0.83 + n[2] * 0.5);
  const strip = Math.max(0, -n[0] * 0.92 + n[1] * 0.1 + n[2] * 0.38) ** 6;
  // Half way between the light and the viewer, for reflections.
  const shine = Math.max(0, n[0] * 0.14 + n[1] * 0.48 + n[2] * 0.865);
  const each = (light: (c: number) => number): Rgb => tint.map(light) as Rgb;
  if (kind === 'glass') {
    const path = (depth * 2) / Math.max(0.22, facing);
    const carried = 0.03 + 0.3 * (n[1] * 0.45 + 0.5) ** 2;
    return each(
      (c) =>
        Math.max(0.01, c) ** (path * 12 + 1.8) * carried +
        shine ** 70 * 0.9 +
        strip * 0.12 +
        edge * 0.05,
    );
  }
  if (kind === 'metal') {
    return each((c) => (0.15 + 0.6 * c) * (0.05 + 0.4 * key + 1.1 * shine ** 14 + 0.6 * strip));
  }
  if (kind === 'stone') {
    // Thin veins where three slow waves cancel out, coloured like the ones in the 3D stone.
    const [x, y, z] = at;
    const wave =
      Math.sin(x * 5 + Math.sin(y * 4.1) * 1.9) +
      Math.sin(y * 6.3 + Math.sin(z * 5.2 + x * 3) * 1.7) +
      Math.sin(z * 4.4 + x * 2.7 + y * 1.3);
    const vein = clamp(1 - Math.abs(wave) / 0.16);
    const grain = 0.8 + 0.4 * Math.abs(Math.sin(x * 211 + y * 97) * Math.sin(y * 173 + z * 131));
    const lit = 0.1 + 0.8 * key + 0.3 * strip;
    return each((c) => (0.045 * grain * (1 - vein) + c * (0.03 + 0.3 * vein)) * lit);
  }
  return each(
    (c) => 0.008 + c * (0.05 + edge * 0.5) * (0.3 + key) + shine ** 40 * 0.3 + strip * 0.05,
  );
}

class Canvas {
  readonly light = new Float32Array(DRAWN * DRAWN * 3);
  private near = new Float32Array(DRAWN * DRAWN).fill(-Infinity);

  constructor() {
    for (let y = 0; y < DRAWN; y++) {
      for (let x = 0; x < DRAWN; x++) {
        const across = (x / DRAWN - 0.5) * 2;
        const pool = clamp(1 - Math.hypot(across * 1.1, (y / DRAWN - 0.4) * 2.2)) ** 2;
        this.light.fill(0.0012 + pool * 0.028, (y * DRAWN + x) * 3, (y * DRAWN + x) * 3 + 3);
      }
    }
  }

  /** `weight` below 1 mixes with what is there, for the reflection in the floor. */
  put(x: number, y: number, z: number, colour: Rgb, weight: number): void {
    const at = y * DRAWN + x;
    if (z <= this.near[at]!) return;
    this.near[at] = z;
    for (let k = 0; k < 3; k++) {
      this.light[at * 3 + k] = this.light[at * 3 + k]! * (1 - weight) + colour[k]! * weight;
    }
  }

  clearDepth(): void {
    this.near.fill(-Infinity);
  }
}

/** Turns a point of the room into picture coordinates and a depth. */
const project = (x: number, y: number, z: number): Rgb => {
  const up = y * Math.cos(RISE) - z * Math.sin(RISE);
  const depth = y * Math.sin(RISE) + z * Math.cos(RISE);
  const size = SCALE / (1 - depth * 0.12);
  return [DRAWN / 2 + x * size, DRAWN / 2 - (up - MIDDLE) * size, depth];
};

function fill(canvas: Canvas, mesh: Mesh, lift: number, mirrored: boolean, kind: Material): void {
  const { positions: p, normals: n, colours: c, depth: d, index } = mesh;
  const spots: Rgb[] = [];
  for (let v = 0; v < d.length; v++) {
    const height = p[v * 3 + 1]! + lift;
    spots.push(project(p[v * 3]!, mirrored ? 2 * FLOOR - height : height, p[v * 3 + 2]!));
  }
  for (let t = 0; t < index.length; t += 3) {
    const [a, b, e] = [index[t]!, index[t + 1]!, index[t + 2]!];
    const [A, B, E] = [spots[a]!, spots[b]!, spots[e]!];
    const area = (B[0] - A[0]) * (E[1] - A[1]) - (B[1] - A[1]) * (E[0] - A[0]);
    if (area === 0) continue;
    const from = (k: 0 | 1) => Math.max(0, Math.ceil(Math.min(A[k], B[k], E[k])));
    const to = (k: 0 | 1) => Math.min(DRAWN - 1, Math.floor(Math.max(A[k], B[k], E[k])));
    for (let y = from(1); y <= to(1); y++) {
      for (let x = from(0); x <= to(0); x++) {
        const v = ((x - A[0]) * (E[1] - A[1]) - (y - A[1]) * (E[0] - A[0])) / area;
        const w = ((B[0] - A[0]) * (y - A[1]) - (B[1] - A[1]) * (x - A[0])) / area;
        const u = 1 - v - w;
        if (u < 0 || v < 0 || w < 0) continue;
        const blend = (list: Float32Array, k: number, wide: number) =>
          list[a * wide + k]! * u + list[b * wide + k]! * v + list[e * wide + k]! * w;
        const raw: Rgb = [blend(n, 0, 3), blend(n, 1, 3), blend(n, 2, 3)];
        const length = Math.hypot(...raw) || 1;
        const [nx, ny, nz] = raw.map((value) => value / length) as Rgb;
        // Into the camera's own directions, so that n[2] says how much a point faces it.
        const normal: Rgb = [
          nx,
          ny * Math.cos(RISE) - nz * Math.sin(RISE),
          ny * Math.sin(RISE) + nz * Math.cos(RISE),
        ];
        const tint: Rgb = [blend(c, 0, 3), blend(c, 1, 3), blend(c, 2, 3)];
        const at: Rgb = [blend(p, 0, 3), blend(p, 1, 3), blend(p, 2, 3)];
        const light = shade(kind, tint, normal, blend(d, 0, 1), at);
        const z = A[2] * u + B[2] * v + E[2] * w;
        const below = mirrored ? clamp(1 - (at[1] + lift - FLOOR) / 1.1) ** 2 * 0.22 : 1;
        canvas.put(x, y, z, light, below);
      }
    }
  }
}

/** The pin and foot, or the low block, that hold the piece. */
function stand(canvas: Canvas, form: Form, lowest: Rgb): void {
  const wide = form.stand === 'pin' ? 0.15 : 0.62;
  for (let ring = 0; ring < 400; ring++) {
    const reach = (ring / 400) * wide;
    for (let step = 0; step < 720; step++) {
      const angle = (step / 720) * Math.PI * 2;
      const at = project(Math.cos(angle) * reach, FLOOR + 0.03, Math.sin(angle) * reach);
      const rim = reach > wide * 0.96 ? 0.03 : 0.012;
      canvas.put(Math.round(at[0]), Math.round(at[1]), at[2], [rim, rim, rim], 1);
    }
  }
  if (form.stand === 'base') return;
  for (let i = 0; i <= 1200; i++) {
    const t = i / 1200;
    const at = project(lowest[0] * t, FLOOR + (lowest[1] - FLOOR) * t, lowest[2] * t);
    for (let x = -4; x <= 4; x++) {
      const light = 0.16 * (1 - Math.abs(x + 1) / 6);
      canvas.put(Math.round(at[0]) + x, Math.round(at[1]), at[2], [light, light, light], 1);
    }
  }
}

/** Turns the form about the upright axis, as the 3D view does before anything is played. */
function turned(mesh: Mesh, angle: number): Mesh {
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  const spin = (list: Float32Array) =>
    list.map((value, i) => {
      if (i % 3 === 1) return value;
      return i % 3 === 0 ? value * c + list[i + 2]! * s : value * c - list[i - 2]! * s;
    });
  return { ...mesh, positions: spin(mesh.positions), normals: spin(mesh.normals) };
}

export async function drawStill(
  form: Form,
  material: Material,
  moment: number,
): Promise<Uint8Array> {
  const angle = form.turn[Math.round(moment * (form.turn.length - 1))]! + 0.35;
  const mesh = turned(form.levels[1], angle);
  const lowest: Rgb = [0, Infinity, 0];
  for (let i = 0; i < mesh.positions.length; i += 3) {
    const [x, y, z] = [mesh.positions[i]!, mesh.positions[i + 1]!, mesh.positions[i + 2]!];
    const close = Math.hypot(x, z) < 0.45 || form.stand === 'base';
    if (close && y < lowest[1]) lowest.splice(0, 3, x, y, z);
  }
  if (!Number.isFinite(lowest[1])) lowest.splice(0, 3, 0, 0, 0);
  const lift = form.stand === 'base' ? FLOOR + 0.05 - lowest[1] : 0;
  const canvas = new Canvas();
  fill(canvas, mesh, lift, true, material);
  canvas.clearDepth();
  stand(canvas, form, lowest);
  fill(canvas, mesh, lift, false, material);
  const pixels = new Uint8Array(canvas.light.length);
  canvas.light.forEach((value, i) => {
    pixels[i] = Math.round(film(value * 1.5) ** (1 / 2.2) * 255);
  });
  const picture = sharp(pixels, { raw: { width: DRAWN, height: DRAWN, channels: 3 } });
  return picture.resize(SIZE, SIZE).webp({ quality: 82 }).toBuffer();
}
