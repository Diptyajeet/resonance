import type { Form } from '@resonance/form';
import * as THREE from 'three/webgpu';
import { createMount, createPlinth, FLOOR, PLINTH } from './room';

/** Room between pieces that stand side by side. */
export const GAP = 2.05;

/** Where the pin meets the piece: the lowest point close to its centre of weight. */
function restingPoint(form: Form): THREE.Vector3 {
  const { positions } = form.levels[1];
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

function lowest(form: Form): number {
  const { positions } = form.levels[1];
  let low = 0;
  for (let i = 1; i < positions.length; i += 3) low = Math.min(low, positions[i]!);
  return low;
}

/** What holds the piece, and how high the piece stands because of it. */
export function standOf(form: Form): { mount: THREE.Group; height: number } {
  return form.stand === 'pin'
    ? { mount: createMount(restingPoint(form)), height: 0 }
    : { mount: createPlinth(), height: FLOOR + PLINTH - lowest(form) };
}

/** Points the camera so that everything fits, whatever the shape of the picture. */
export function aim(
  camera: THREE.PerspectiveCamera,
  size: { width: number; height: number },
  count: number,
  tilt: number,
) {
  const aspect = size.width / size.height;
  const wide = count > 1 ? count * GAP : 2.5;
  const half = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const distance = Math.max(2.7 / (2 * half), wide / (2 * half * aspect)) + 0.4;
  const rise = Math.atan2(0.78, distance) + tilt;
  // Never below the floor.
  const height = Math.max(FLOOR + 0.12, -0.16 + Math.sin(rise) * distance);
  camera.position.set(0, height, Math.cos(rise) * distance);
  camera.lookAt(0, -0.16, 0);
}
