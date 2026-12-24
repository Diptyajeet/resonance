import {
  attribute,
  cameraPosition,
  dot,
  exp,
  float,
  Fn,
  interleavedGradientNoise,
  length,
  log,
  max,
  mix,
  mx_noise_float,
  normalize,
  positionGeometry,
  screenCoordinate,
  sign,
  smoothstep,
  uniform,
  uniformArray,
  varying,
  vec3,
  vec4,
} from 'three/tsl';
import * as THREE from 'three/webgpu';
import { FLOOR } from '../room';

/** Pieces that can be shown in full at the same time, on any tier. */
export const MOST_NEAR = 10;

/** What every material in the gallery shares. The frame loop writes it. */
export function createShared() {
  return {
    /** Where the visitor stands, on the floor. */
    here: uniform(new THREE.Vector2()),
    /** Light reaches this far from there. */
    reach: uniform(20),
    /** Pieces this far in front of the visitor's spot are not drawn. */
    front: uniform(10),
    /** Places of pieces shown in full (x, z), and how far each has taken over, from 0 to 1. */
    taken: uniformArray(Array.from({ length: MOST_NEAR }, () => new THREE.Vector4(0, 0, 0, 0))),
  };
}
export type Shared = ReturnType<typeof createShared>;

const centre = attribute<'vec2'>('centre', 'vec2');

/** Whoever stands between the visitor and the piece they look at dissolves: 1 is all there. */
const aside = (shared: Shared) =>
  smoothstep(shared.front.mul(1.3), shared.front.mul(0.8), centre.y.sub(shared.here.y));

/** Pieces far from the visitor stand in the dark. New squares come out of it slowly. */
const lit = (shared: Shared) => {
  const arrived = uniform(0).onObjectUpdate(
    ({ object }) => (object?.userData.arrived as number | undefined) ?? 1,
  );
  const near = smoothstep(shared.reach, shared.reach.mul(0.35), length(centre.sub(shared.here)));
  return varying(near.mul(near).mul(aside(shared)).mul(arrived));
};

/**
 * One strong light on each piece, worked out in the shader. Thirty real lamps would be far too
 * slow, and at this size nobody can tell. `mirrored` draws the picture in the floor.
 */
export function createDistantMaterial(shared: Shared, mirrored: boolean): THREE.NodeMaterial {
  const material = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
  const at = positionGeometry;
  const kind = varying(attribute<'float'>('kind', 'float'));
  const tint = varying(attribute<'vec3'>('tint', 'vec3'));
  const light = lit(shared);

  const noise = interleavedGradientNoise(screenCoordinate.xy);
  const there = noise.lessThan(varying(aside(shared)));
  if (mirrored) {
    material.positionNode = vec3(at.x, float(FLOOR * 2).sub(at.y), at.z);
    material.maskNode = there;
  } else {
    const gone = Fn(() => {
      const most = float(0).toVar();
      for (let i = 0; i < MOST_NEAR; i++) {
        const spot = shared.taken.element(i) as unknown as ReturnType<typeof vec4>;
        const same = length(centre.sub(spot.xy)).lessThan(0.4);
        most.assign(max(most, same.select(spot.z, 0)));
      }
      return most;
    })();
    const hidden = varying(attribute<'float'>('kind', 'float').greaterThan(3.5).select(0, gone));
    material.maskNode = noise.greaterThanEqual(hidden).and(there);
  }

  material.colorNode = Fn(() => {
    const place = varying(at);
    // The reflection is the piece as seen by an eye under the floor.
    const eye = mirrored
      ? vec3(cameraPosition.x, float(FLOOR * 2).sub(cameraPosition.y), cameraPosition.z)
      : cameraPosition;
    const view = normalize(eye.sub(place)).toVar();
    const raw = normalize(varying(attribute<'vec3'>('normal', 'vec3'))).toVar();
    // Blades are seen from both sides.
    const n = raw.mul(sign(dot(raw, view)).add(0.001)).toVar();
    const facing = dot(n, view).abs().clamp().toVar();
    const edge = facing.oneMinus().pow(3).toVar();
    const lamp = normalize(vec3(0.25, 0.83, 0.5));
    const key = dot(n, lamp).max(0).toVar();
    const shine = dot(n, normalize(lamp.add(view)))
      .max(0)
      .toVar();
    const strip = dot(n, vec3(-0.92, 0.1, 0.38))
      .max(0)
      .pow(6)
      .toVar();
    const c = tint.clamp(0.01, 1).toVar();

    const carried = n.y.mul(0.45).add(0.5).pow(2).mul(0.42).add(0.03);
    const path = float(1.1).div(facing.max(0.22)).add(1);
    const glass = exp(log(c).mul(path))
      .mul(carried)
      .add(shine.pow(60).mul(0.8))
      .add(strip.mul(0.1));
    const metal = c
      .mul(0.6)
      .add(0.15)
      .mul(key.mul(0.4).add(0.05).add(shine.pow(14).mul(1.1)).add(strip.mul(0.6)));
    const vein = smoothstep(0.1, 0, mx_noise_float(place.mul(vec3(2.6, 1.7, 2.6))).abs());
    const stone = mix(vec3(0.05), c.mul(0.5), vein.mul(0.8).add(0.08)).mul(
      key.mul(0.9).add(strip.mul(0.35)).add(0.1),
    );
    const ink = c
      .mul(edge.mul(0.5).add(0.05))
      .mul(key.add(0.3))
      .add(shine.pow(40).mul(0.3))
      .add(strip.mul(0.05))
      .add(0.006);
    const steel = c.mul(key.mul(0.7).add(shine.pow(20)).add(0.12));

    const colour = kind
      .lessThan(0.5)
      .select(
        glass,
        kind
          .lessThan(1.5)
          .select(metal, kind.lessThan(2.5).select(stone, kind.lessThan(3.5).select(ink, steel))),
      )
      .toVar();
    colour.mulAssign(light.mul(1.5));
    if (mirrored) {
      // Reflections in worn stone are clear at the foot and lost higher up.
      const height = place.y.sub(FLOOR);
      colour.mulAssign(smoothstep(2.3, 0, height).pow(1.7).mul(0.32));
    }
    return vec4(colour, 1);
  })();
  return material;
}

/** Adds light to a black floor. The reflections lie under it and show through. */
export function createPoolMaterial(shared: Shared): THREE.NodeMaterial {
  const material = new THREE.MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const from = varying(positionGeometry.xz.sub(centre));
  const away = length(from);
  // The piece keeps some of the light from the floor right below it.
  const shadow = smoothstep(0, 0.7, away).mul(0.3).add(0.7);
  const pool = smoothstep(2.9, 0, away).pow(2.6).mul(shadow).mul(0.034);
  material.colorNode = vec4(vec3(0.92, 0.95, 1).mul(pool).mul(lit(shared)), 1);
  return material;
}
