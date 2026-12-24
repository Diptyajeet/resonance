import type { Mesh as FormMesh } from '@resonance/form';
import * as THREE from 'three/webgpu';
import {
  attribute,
  dot,
  exp,
  float,
  log,
  mix,
  normalView,
  normalWorld,
  normalize,
  positionViewDirection,
  smoothstep,
  uniform,
  vec3,
} from 'three/tsl';

export function toGeometry(mesh: FormMesh): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(mesh.positions, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(mesh.normals, 3));
  geometry.setAttribute('tint', new THREE.BufferAttribute(mesh.colours, 3));
  geometry.setAttribute('moment', new THREE.BufferAttribute(mesh.time, 1));
  geometry.setAttribute('depth', new THREE.BufferAttribute(mesh.depth, 1));
  geometry.setIndex(new THREE.BufferAttribute(mesh.index, 1));
  geometry.computeBoundingSphere();
  return geometry;
}

/**
 * Cast glass in two layers over one geometry. The inner layer is the far wall of the glass,
 * drawn first as an ordinary surface. The outer layer then bends that picture, so one loop of
 * the ribbon is really seen through another.
 */
export function createGlass() {
  const playhead = uniform(0);
  // Anti-aliasing reads values slightly outside thin triangles, where depth can fall below
  // zero. Negative glass would amplify light instead of absorbing it, so both are limited.
  const tint = attribute<'vec3'>('tint', 'vec3').clamp(0.02, 1);
  const depth = attribute<'float'>('depth', 'float').max(0);
  const moment = attribute<'float'>('moment', 'float');

  // Beer's law: colour deepens with the length of glass the light crosses. At a glancing
  // angle the path is longer, so edges run dark and saturated, as they do in cast glass.
  const facing = dot(normalView, positionViewDirection).abs().clamp();
  const path = depth.mul(2).div(facing.max(0.22));
  const absorbed = exp(log(tint).mul(path.mul(12).add(0.45)));
  // Light from the wall behind and the key above, carried through the body of the glass.
  const behind = dot(normalWorld, normalize(vec3(-0.25, 0.75, -0.6)))
    .mul(0.5)
    .add(0.5);
  // The moment being heard carries its own light.
  const away = moment.sub(playhead).div(0.045);
  const heard = exp(away.mul(away).negate());

  const inner = new THREE.MeshStandardNodeMaterial({
    color: 0x000000,
    roughness: 0.16,
    metalness: 0,
    side: THREE.BackSide,
    transparent: true,
    depthWrite: false,
    envMapIntensity: 0.9,
  });
  inner.emissiveNode = absorbed
    .mul(mix(float(0.05), float(0.55), behind.mul(behind)))
    .add(absorbed.mul(tint).mul(heard).mul(0.3));

  // Thin glass lets the next loop show through. Thick glass hides it.
  inner.opacityNode = mix(float(0.5), float(0.96), smoothstep(0.02, 0.16, path));

  const outer = new THREE.MeshPhysicalNodeMaterial({
    color: 0xffffff,
    roughness: 0.05,
    metalness: 0,
    ior: 1.5,
    transmission: 1,
    side: THREE.FrontSide,
  });
  outer.thicknessNode = depth.mul(2.5);
  outer.attenuationColorNode = tint;
  outer.attenuationDistanceNode = float(0.3);
  outer.emissiveNode = absorbed.mul(tint).mul(behind.mul(0.1).add(heard.mul(0.1)));

  return {
    inner,
    outer,
    playhead,
    dispose: () => {
      inner.dispose();
      outer.dispose();
    },
  };
}
