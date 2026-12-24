import type { RoomView } from '@resonance/shared/room';
import { color, exp, instancedBufferAttribute, length, smoothstep, uv } from 'three/tsl';
import * as THREE from 'three/webgpu';
import { FLOOR, NOT_MIRRORED } from './room';

const MOST = 32;
const WARM = 0xffe2bd;
/** Seconds. A pulse swells quickly and sinks slowly, far from anything that flickers. */
const SWELL = 0.18;
const SINK = 1.3;
const ARRIVE = 1.4;

interface Light {
  slot: number;
  /** From 0, not there, to 1. */
  here: number;
  staying: boolean;
  place: THREE.Vector3;
}

/**
 * Everyone gets a place beside or behind the piece and keeps it, whoever else comes or goes.
 * In front, the lights would lie on top of the controls.
 */
function placeAt(slot: number): THREE.Vector3 {
  // Steps of the golden ratio leave no two lights close together, however many there are.
  const along = ((slot + 1) * 0.618034) % 1;
  const angle = Math.PI * (0.42 + along * 1.16);
  const far = 0.92 + ((slot * 0.41) % 1) * 0.24;
  const height = 0.17 + ((slot * 0.755) % 1) * 0.38;
  return new THREE.Vector3(Math.sin(angle) * far, FLOOR + height, Math.cos(angle) * far);
}

const pulseAt = (seconds: number) =>
  seconds < SWELL
    ? Math.sin(((seconds / SWELL) * Math.PI) / 2)
    : Math.max(0, 1 - (seconds - SWELL) / SINK) ** 2;

/** People as small warm lights. All of them are drawn at once. */
export function createLights() {
  const lights = new Map<string, Light>();
  const strength = new THREE.InstancedBufferAttribute(new Float32Array(MOST), 1);
  strength.setUsage(THREE.DynamicDrawUsage);
  const power = instancedBufferAttribute<'float'>(strength, 'float');

  const core = new THREE.MeshBasicNodeMaterial();
  core.colorNode = color(WARM).mul(power.mul(1.1));
  const glow = new THREE.MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  // Falls off quickly at first and slowly further out, as light in air does. A flat middle would
  // look like a coin.
  const away = length(uv().sub(0.5)).mul(2);
  const reach = exp(away.mul(-6)).mul(smoothstep(1, 0.3, away));
  glow.colorNode = color(WARM).mul(reach.mul(power).mul(0.5));

  const cores = new THREE.InstancedMesh(new THREE.SphereGeometry(0.011, 16, 12), core, MOST);
  const halos = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), glow, MOST);
  const group = new THREE.Group();
  for (const mesh of [cores, halos]) {
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.count = 0;
    group.add(mesh);
  }
  cores.layers.set(NOT_MIRRORED);
  // Last, because the glass of the piece would hide them otherwise.
  halos.renderOrder = 20;

  const matrix = new THREE.Matrix4();
  const spot = new THREE.Vector3();
  const size = new THREE.Vector3();

  const freeSlot = () => {
    const taken = new Set([...lights.values()].map(({ slot }) => slot));
    let slot = 0;
    while (taken.has(slot)) slot += 1;
    return slot;
  };

  return {
    group,
    placeOf: (who: string) => lights.get(who)?.place,

    /** Advances by one frame. Returns whether another one is needed. */
    step(
      dt: number,
      room: RoomView | null,
      pulses: Map<string, number>,
      camera: THREE.Camera,
      quiet: boolean,
    ): boolean {
      for (const light of lights.values()) light.staying = false;
      for (const { who } of room?.people ?? []) {
        let light = lights.get(who);
        if (!light && lights.size < MOST) {
          const slot = freeSlot();
          light = { slot, here: 0, staying: true, place: placeAt(slot) };
          lights.set(who, light);
        }
        if (light) light.staying = true;
      }
      let moving = false;
      let i = 0;
      const now = performance.now();
      for (const [who, light] of lights) {
        const goal = light.staying ? 1 : 0;
        const step = dt / ARRIVE;
        light.here += Math.max(-step, Math.min(step, goal - light.here));
        if (!light.staying && light.here <= 0) {
          lights.delete(who);
          moving = true;
          continue;
        }
        const since = (now - (pulses.get(who) ?? -Infinity)) / 1000;
        const pulse = pulseAt(since);
        if (light.here !== goal || since < SWELL + SINK) moving = true;
        const here = light.here * light.here * (3 - 2 * light.here);
        // Arrives from the floor. With reduced motion it only becomes brighter, in its place.
        spot.copy(light.place);
        if (!quiet) spot.y -= (1 - here) * 0.12;
        const lead = room?.host === who ? 1.25 : 1;
        strength.setX(i, here * (1 + pulse * 0.9));
        cores.setMatrixAt(i, matrix.compose(spot, camera.quaternion, size.setScalar(lead)));
        const wide = (quiet ? 0.26 : 0.26 + pulse * 0.2) * lead;
        halos.setMatrixAt(i, matrix.compose(spot, camera.quaternion, size.setScalar(wide)));
        i += 1;
      }
      cores.count = i;
      halos.count = i;
      cores.instanceMatrix.needsUpdate = true;
      halos.instanceMatrix.needsUpdate = true;
      strength.needsUpdate = true;
      return moving;
    },

    dispose(): void {
      for (const mesh of [cores, halos]) {
        mesh.geometry.dispose();
        mesh.dispose();
      }
      core.dispose();
      glow.dispose();
    },
  };
}
