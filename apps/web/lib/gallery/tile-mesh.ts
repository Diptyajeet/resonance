import { unpackDistant, type Family } from '@resonance/form';
import * as THREE from 'three/webgpu';
import { materialOf } from '../describe';
import type { Material } from '../materials';
import { FLOOR, PLINTH } from '../room';
import type { Tile, TilePiece } from '../tiles';

/** Saved places are close together. The room gives every piece more air. */
export const SPACE = 1.6;

const KINDS: Record<Material, number> = { glass: 0, metal: 1, stone: 2, ink: 3 };
/** Pins, feet and plinths. They stay when a piece is replaced by its full form. */
export const STEEL = 4;

export interface Stand {
  piece: TilePiece;
  x: number;
  z: number;
}

export const standOf = (piece: TilePiece): Stand => ({
  piece,
  x: piece.x * SPACE,
  z: piece.y * SPACE,
});

const standsAlone = (family: Family) => family === 'monolith';

/** Grows as needed, then becomes one geometry. */
class Parts {
  position: number[] = [];
  normal: number[] = [];
  tint: number[] = [];
  kind: number[] = [];
  centre: number[] = [];
  index: number[] = [];

  point(at: readonly number[], normal: readonly number[], tint: readonly number[], kind: number) {
    this.position.push(at[0]!, at[1]!, at[2]!);
    this.normal.push(normal[0]!, normal[1]!, normal[2]!);
    this.tint.push(tint[0]!, tint[1]!, tint[2]!);
    this.kind.push(kind);
    return this.kind.length - 1;
  }

  /** A disc with a rim, seen from above. */
  disc(x: number, z: number, radius: number, height: number, sides: number) {
    const tone = [0.02, 0.019, 0.018];
    const top = this.point([x, FLOOR + height, z], [0, 1, 0], tone, STEEL);
    for (let i = 0; i < sides; i++) {
      const angle = (i / sides) * Math.PI * 2;
      const out = [Math.cos(angle), Math.sin(angle)] as const;
      const [px, pz] = [x + out[0] * radius, z + out[1] * radius];
      this.point([px, FLOOR + height, pz], [0, 1, 0], tone, STEEL);
      this.point([px, FLOOR + height, pz], [out[0], 0, out[1]], tone, STEEL);
      this.point([px, FLOOR, pz], [out[0], 0, out[1]], tone, STEEL);
      const a = top + 1 + i * 3;
      const b = top + 1 + ((i + 1) % sides) * 3;
      this.index.push(top, b, a, a + 1, b + 1, a + 2, b + 1, b + 2, a + 2);
    }
  }

  pin(from: THREE.Vector3, to: THREE.Vector3) {
    const along = to.clone().sub(from).normalize();
    const side = new THREE.Vector3(0, 0, 1).cross(along).normalize();
    const front = along.clone().cross(side);
    const first = this.kind.length;
    for (const end of [from, to]) {
      for (let i = 0; i < 4; i++) {
        const angle = (i / 4) * Math.PI * 2;
        const out = side
          .clone()
          .multiplyScalar(Math.cos(angle))
          .addScaledVector(front, Math.sin(angle));
        const at = end.clone().addScaledVector(out, 0.012);
        this.point(at.toArray(), out.toArray(), [0.24, 0.23, 0.21], STEEL);
      }
    }
    for (let i = 0; i < 4; i++) {
      const [a, b] = [first + i, first + ((i + 1) % 4)];
      this.index.push(a, b, a + 4, b, b + 4, a + 4);
    }
  }
}

function normalsOf(positions: Float32Array, index: Uint16Array): Float32Array {
  const normals = new Float32Array(positions.length);
  const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  for (let t = 0; t < index.length; t += 3) {
    const corners = [index[t]! * 3, index[t + 1]! * 3, index[t + 2]! * 3] as const;
    a.fromArray(positions, corners[0]);
    b.fromArray(positions, corners[1]).sub(a);
    c.fromArray(positions, corners[2]).sub(a);
    b.cross(c);
    for (const corner of corners) {
      normals[corner]! += b.x;
      normals[corner + 1]! += b.y;
      normals[corner + 2]! += b.z;
    }
  }
  for (let i = 0; i < normals.length; i += 3) {
    a.fromArray(normals, i).normalize().toArray(normals, i);
  }
  return normals;
}

/** The lowest point near the middle, where the pin holds the piece. */
function restingPoint(positions: Float32Array): THREE.Vector3 {
  const rest = new THREE.Vector3(0, Infinity, 0);
  for (const reach of [0.3, 0.55, 1.1]) {
    for (let i = 0; i < positions.length; i += 3) {
      const near = Math.hypot(positions[i]!, positions[i + 2]!) < reach;
      if (near && positions[i + 1]! < rest.y) rest.fromArray(positions, i);
    }
    if (rest.y < 0) break;
  }
  return rest;
}

/** Everything on one square of the floor, in one geometry, so that it is one draw call. */
export function buildTile(tile: Tile): THREE.BufferGeometry {
  const parts = new Parts();
  for (const piece of tile) {
    const { x, z } = standOf(piece);
    const bytes = Uint8Array.from(atob(piece.form), (letter) => letter.charCodeAt(0));
    const { positions, colours, index } = unpackDistant(bytes);
    const normals = normalsOf(positions, index);
    const kind = KINDS[materialOf(piece.family, piece.material)];
    let low = Infinity;
    for (let i = 1; i < positions.length; i += 3) low = Math.min(low, positions[i]!);
    const lift = standsAlone(piece.family) ? FLOOR + PLINTH - low : 0;
    const first = parts.kind.length;
    for (let i = 0; i < positions.length; i += 3) {
      parts.point(
        [positions[i]! + x, positions[i + 1]! + lift, positions[i + 2]! + z],
        normals.subarray(i, i + 3) as unknown as number[],
        colours.subarray(i, i + 3) as unknown as number[],
        kind,
      );
    }
    for (const corner of index) parts.index.push(first + corner);
    if (standsAlone(piece.family)) parts.disc(x, z, 0.62, PLINTH, 28);
    else {
      parts.disc(x, z, 0.15, 0.03, 14);
      const touch = restingPoint(positions);
      parts.pin(new THREE.Vector3(x, FLOOR, z), touch.add(new THREE.Vector3(x, 0, z)));
    }
    while (parts.centre.length < parts.kind.length * 2) parts.centre.push(x, z);
  }
  const geometry = new THREE.BufferGeometry();
  const set = (name: string, list: number[], size: number) =>
    geometry.setAttribute(name, new THREE.BufferAttribute(new Float32Array(list), size));
  set('position', parts.position, 3);
  set('normal', parts.normal, 3);
  set('tint', parts.tint, 3);
  set('kind', parts.kind, 1);
  set('centre', parts.centre, 2);
  geometry.setIndex(new THREE.BufferAttribute(new Uint32Array(parts.index), 1));
  geometry.computeBoundingSphere();
  return geometry;
}

/** One square of light on the floor under each piece. */
export function buildPools(tile: Tile): THREE.BufferGeometry {
  const REACH = 3;
  const [position, centre, index]: number[][] = [[], [], []];
  tile.map(standOf).forEach(({ x, z }, i) => {
    for (const [dx, dz] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ] as const) {
      position!.push(x + dx * REACH, FLOOR, z + dz * REACH);
      centre!.push(x, z);
    }
    index!.push(...[0, 2, 1, 0, 3, 2].map((corner) => i * 4 + corner));
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position!, 3));
  geometry.setAttribute('centre', new THREE.Float32BufferAttribute(centre!, 2));
  geometry.setIndex(index!);
  geometry.computeBoundingSphere();
  return geometry;
}
