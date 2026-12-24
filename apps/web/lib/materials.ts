import type { Mesh as FormMesh } from '@resonance/form';
import * as THREE from 'three/webgpu';
import {
  attribute,
  dot,
  exp,
  float,
  log,
  mix,
  mx_fractal_noise_float,
  normalize,
  normalView,
  normalWorld,
  positionLocal,
  positionViewDirection,
  smoothstep,
  uniform,
  vec3,
} from 'three/tsl';
import { surface, type Live } from './live';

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

export type Material = 'glass' | 'metal' | 'stone' | 'ink';

export const createMaterial = (kind: Material, live: Live): THREE.NodeMaterial[] =>
  ({ glass, metal, stone, ink })[kind](live);

/** How far a new form has grown over the old one, from 0 to 1 along the track. */
export const createWipe = () => uniform(0);
export type Wipe = ReturnType<typeof createWipe>;

/** Shows only the part of a form that the wipe has reached, or has not reached yet. */
export function wipeMaterial(material: THREE.NodeMaterial, wipe: Wipe, leaving: boolean): void {
  const moment = attribute<'float'>('moment', 'float');
  material.maskNode = leaving ? moment.greaterThan(wipe) : moment.lessThanEqual(wipe);
}

/**
 * Cast glass in two layers over one geometry. The inner layer is the far wall of the glass,
 * drawn first as an ordinary surface. The outer layer then bends that picture, so one loop of
 * the ribbon is really seen through another.
 */
function glass(live: Live): THREE.NodeMaterial[] {
  const { tint, depth, heard, position } = surface(live);
  // Beer's law: colour deepens with the length of glass the light crosses. At a glancing
  // angle the path is longer, so edges run dark and saturated, as they do in cast glass.
  const facing = dot(normalView, positionViewDirection).abs().clamp();
  const path = depth.mul(2).div(facing.max(0.22));
  const absorbed = exp(log(tint).mul(path.mul(12).add(0.45)));
  // Light from the wall behind and the key above, carried through the body of the glass.
  const behind = dot(normalWorld, normalize(vec3(-0.25, 0.75, -0.6)))
    .mul(0.5)
    .add(0.5);
  const carried = mix(float(0.05), float(0.55), behind.mul(behind)).mul(live.awake);
  const spoken = heard.mul(live.level.mul(0.7).add(0.3));

  const inner = new THREE.MeshStandardNodeMaterial({
    color: 0x000000,
    roughness: 0.16,
    metalness: 0,
    side: THREE.BackSide,
    transparent: true,
    depthWrite: false,
    envMapIntensity: 0.9,
  });
  inner.positionNode = position;
  inner.emissiveNode = absorbed.mul(carried).add(absorbed.mul(tint).mul(spoken));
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
  outer.positionNode = position;
  outer.thicknessNode = depth.mul(2.5);
  outer.attenuationColorNode = tint;
  outer.attenuationDistanceNode = float(0.3);
  outer.emissiveNode = absorbed
    .mul(tint)
    .mul(behind.mul(0.1).mul(live.awake).add(spoken.mul(0.33)));
  return [inner, outer];
}

/**
 * Glass for the gallery, where several pieces stand close by. It carries light and shines like
 * the real one, but does not bend what is behind it, which would need a copy of the whole picture.
 */
export function simpleGlass(live: Live): THREE.NodeMaterial {
  const { tint, depth, position } = surface(live);
  const facing = dot(normalView, positionViewDirection).abs().clamp();
  const path = depth.mul(2).div(facing.max(0.22));
  const behind = dot(normalWorld, normalize(vec3(-0.25, 0.75, -0.6)))
    .mul(0.5)
    .add(0.5);
  const material = new THREE.MeshPhysicalNodeMaterial({ color: 0x000000, roughness: 0.08 });
  material.positionNode = position;
  material.emissiveNode = exp(log(tint).mul(path.mul(12).add(0.8))).mul(
    mix(float(0.05), float(0.5), behind.mul(behind)),
  );
  return material;
}

/** Brushed metal, coloured in the metal itself as anodising does. */
function metal(live: Live): THREE.NodeMaterial[] {
  const { tint, heard, position } = surface(live);
  const material = new THREE.MeshPhysicalNodeMaterial({ metalness: 1 });
  const grain = mx_fractal_noise_float(positionLocal.mul(vec3(60, 9, 60)), 2);
  material.positionNode = position;
  material.colorNode = mix(vec3(0.5, 0.49, 0.47), tint.mul(0.85), 0.7);
  material.roughnessNode = grain.mul(0.09).add(0.4);
  material.emissiveNode = tint.mul(tint).mul(heard.mul(live.level.mul(0.55).add(0.22)));
  return [material];
}

/** Dark split stone. The colour lies in it like a mineral and shows most where it is cut. */
function stone(live: Live): THREE.NodeMaterial[] {
  const { tint, heard, position } = surface(live);
  const material = new THREE.MeshStandardNodeMaterial({ metalness: 0 });
  const veins = mx_fractal_noise_float(positionLocal.mul(vec3(2.6, 1.7, 2.6)), 4);
  const grain = mx_fractal_noise_float(positionLocal.mul(70), 2);
  // Veins lie where the noise crosses zero, which gives long thin lines instead of spots.
  const vein = smoothstep(0.09, 0, veins.abs());
  const rock = mix(vec3(0.026, 0.026, 0.027), vec3(0.085, 0.083, 0.08), grain.mul(0.5).add(0.5));
  material.positionNode = position;
  material.colorNode = mix(rock, tint.mul(0.6), vein.mul(0.8).add(0.07));
  material.roughnessNode = mix(float(0.78), float(0.42), vein);
  material.emissiveNode = tint
    .mul(tint)
    .mul(vein.mul(0.75).add(0.25))
    .mul(heard.mul(live.level.mul(1.1).add(0.4)));
  return [material];
}

/** Black lacquer. Colour appears only where the surface turns away from the viewer. */
function ink(live: Live): THREE.NodeMaterial[] {
  const { tint, heard, position } = surface(live);
  const facing = dot(normalView, positionViewDirection).abs().clamp();
  const edge = facing.oneMinus().pow(3);
  const material = new THREE.MeshPhysicalNodeMaterial({
    metalness: 0,
    roughness: 0.5,
    specularIntensity: 0.5,
    clearcoat: 0.45,
    clearcoatRoughness: 0.12,
  });
  material.positionNode = position;
  material.colorNode = mix(vec3(0.008), tint.mul(0.45), edge.mul(0.9).add(0.02));
  material.emissiveNode = tint.mul(tint).mul(
    edge
      .mul(0.16)
      .mul(live.awake)
      .add(heard.mul(live.level.mul(0.4).add(0.16))),
  );
  return [material];
}
