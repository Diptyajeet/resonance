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

/** Cast glass: clear where it is thin, deeply coloured where the music made it thick. */
export function createGlass() {
  const playhead = uniform(0);
  const tint = attribute<'vec3'>('tint', 'vec3');
  const depth = attribute<'float'>('depth', 'float');
  const moment = attribute<'float'>('moment', 'float');

  const material = new THREE.MeshPhysicalNodeMaterial({
    color: 0xffffff,
    roughness: 0.07,
    metalness: 0,
    ior: 1.5,
    transmission: 1,
    side: THREE.DoubleSide,
    specularIntensity: 1,
    envMapIntensity: 1,
  });
  material.thicknessNode = depth.mul(3);
  material.attenuationColorNode = tint;
  material.attenuationDistanceNode = float(0.4);

  // Beer's law: colour deepens with the length of glass the light crosses. At a glancing
  // angle the path is longer, so edges run dark and saturated, as they do in cast glass.
  const facing = dot(normalView, positionViewDirection).abs().clamp();
  const path = depth.mul(2).div(facing.max(0.3));
  const absorbed = exp(log(tint.max(0.004)).mul(path.mul(11)));
  // Light from the wall behind and the key above, carried through the body of the glass.
  const behind = dot(normalWorld, normalize(vec3(-0.25, 0.75, -0.6))).mul(0.5).add(0.5);
  const carried = mix(float(0.05), float(0.42), behind.mul(behind));
  // The moment being heard carries its own light.
  const away = moment.sub(playhead).div(0.05);
  const heard = exp(away.mul(away).negate());
  material.emissiveNode = absorbed.mul(carried.add(heard.mul(0.55)));
  return { material, playhead };
}
