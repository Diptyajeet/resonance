import * as THREE from 'three/webgpu';
import { FLOOR } from '../room';
import type { Stand } from './tile-mesh';
import type { World } from './world';

interface Target {
  element: HTMLElement;
  camera: THREE.PerspectiveCamera;
  world: World;
  quiet: boolean;
  onChoose: (stand: Stand) => void;
  onLeave: () => void;
}

const KEYS: Record<string, [x: number, z: number]> = {
  ArrowLeft: [-1, 0],
  a: [-1, 0],
  ArrowRight: [1, 0],
  d: [1, 0],
  ArrowUp: [0, -1],
  w: [0, -1],
  ArrowDown: [0, 1],
  s: [0, 1],
};

/** Drag to move, wheel or pinch to come closer, click a piece to visit it. Keys do the same. */
export function listenToGallery(target: Target): () => void {
  const { element, camera, world, quiet, onChoose, onLeave } = target;
  const stop = new AbortController();
  const options = { signal: stop.signal };
  const caster = new THREE.Raycaster();
  const fingers = new Map<number, { x: number; y: number }>();
  let travelled = 0;
  let speed = { x: 0, y: 0, at: 0 };

  const rayAt = (event: { clientX: number; clientY: number }) => {
    const box = element.getBoundingClientRect();
    const x = ((event.clientX - box.left) / box.width) * 2 - 1;
    const y = 1 - ((event.clientY - box.top) / box.height) * 2;
    caster.setFromCamera(new THREE.Vector2(x, y), camera);
    return caster.ray;
  };
  const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), -FLOOR);
  const spotAt = (event: { clientX: number; clientY: number }) =>
    rayAt(event).intersectPlane(ground, new THREE.Vector3());

  const spread = () => {
    const [a, b] = [...fingers.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  };

  element.addEventListener(
    'pointerdown',
    (event) => {
      if (event.button !== 0) return;
      if (fingers.size === 0) travelled = 0;
      fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      element.setPointerCapture(event.pointerId);
      speed = { x: 0, y: 0, at: event.timeStamp };
      world.drag(0, 0, true, camera.fov);
    },
    options,
  );
  element.addEventListener(
    'pointermove',
    (event) => {
      const last = fingers.get(event.pointerId);
      if (!last) {
        if (event.pointerType === 'mouse') {
          element.style.cursor = world.under(rayAt(event)) ? 'pointer' : 'grab';
        }
        return;
      }
      const before = spread();
      const [dx, dy] = [event.clientX - last.x, event.clientY - last.y];
      fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      travelled += Math.hypot(dx, dy);
      // A hand is never quite still. A click may shake a little.
      if (travelled < 5) return;
      element.style.cursor = 'grabbing';
      const height = element.clientHeight * fingers.size;
      world.drag(dx / height, dy / height, true, camera.fov);
      const after = spread();
      if (before && after) world.zoom(before / after, null);
      const time = Math.max(1, event.timeStamp - speed.at);
      const share = Math.min(1, time / 60);
      speed = {
        x: speed.x + (dx / height / time - speed.x) * share,
        y: speed.y + (dy / height / time - speed.y) * share,
        at: event.timeStamp,
      };
    },
    options,
  );
  const lift = (event: PointerEvent) => {
    if (!fingers.delete(event.pointerId) || fingers.size) return;
    element.style.cursor = 'grab';
    if (event.type === 'pointercancel') return;
    if (travelled < 5) {
      const found = world.under(rayAt(event));
      if (found) onChoose(found);
    } else if (!quiet && event.timeStamp - speed.at < 60) {
      world.drag(speed.x * 220, speed.y * 220, false, camera.fov);
    }
  };
  element.addEventListener('pointerup', lift, options);
  element.addEventListener('pointercancel', lift, options);
  element.addEventListener(
    'wheel',
    (event) => {
      event.preventDefault();
      const lines = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 24 : 1;
      const amount = Math.max(-300, Math.min(300, event.deltaY * lines));
      world.zoom(Math.exp(amount * (event.ctrlKey ? 0.008 : 0.0016)), spotAt(event));
    },
    { ...options, passive: false },
  );
  element.addEventListener(
    'keydown',
    (event) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const step = KEYS[event.key];
      const { key } = event;
      if (step) world.walk(...step);
      else if (key === '+' || key === '=') world.zoom(0.75, null);
      else if (key === '-') world.zoom(1 / 0.75, null);
      else if (key === 'Enter') {
        const found = world.nearest();
        if (found) onChoose(found);
      } else if (key === 'Escape') onLeave();
      else return;
      event.preventDefault();
    },
    options,
  );
  return () => stop.abort();
}
