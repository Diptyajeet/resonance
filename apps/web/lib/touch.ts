import type { Form } from '@resonance/form';
import * as THREE from 'three/webgpu';
import type { Hand } from './motion';

const LOWEST = -0.28;
const HIGHEST = 0.75;

export interface TouchTarget {
  canvas: HTMLElement;
  camera: THREE.Camera;
  /** A light version of the form, used only to find what the pointer is on. */
  body: THREE.Mesh;
  form: Form;
  /** Without this right, dragging always turns the piece. */
  mayScrub: () => boolean;
  hand: Hand;
  onScrub: (moment: number, done: boolean) => void;
  onChange: () => void;
}

/** Dragging on the form moves through the music. Dragging beside it turns the piece. */
export function listenToHand(target: TouchTarget): () => void {
  const { canvas, camera, body, form, hand, mayScrub, onScrub, onChange } = target;
  const ray = new THREE.Raycaster();
  const point = new THREE.Vector3();
  const pointer = new THREE.Vector2();
  let mode: 'rest' | 'scrub' | 'orbit' = 'rest';
  let last = { x: 0, y: 0 };

  const momentUnder = (event: PointerEvent): number | null => {
    if (!mayScrub()) return null;
    const box = canvas.getBoundingClientRect();
    pointer.set(
      ((event.clientX - box.left) / box.width) * 2 - 1,
      1 - ((event.clientY - box.top) / box.height) * 2,
    );
    ray.setFromCamera(pointer, camera);
    const [hit] = ray.intersectObject(body, false);
    return hit?.face ? body.geometry.getAttribute('moment').getX(hit.face.a) : null;
  };

  /** The nearest moment on the line, preferring ones close in time where loops overlap. */
  const momentAlong = (event: PointerEvent, from: number): number => {
    const box = canvas.getBoundingClientRect();
    const count = form.path.length / 3;
    let best = from;
    let least = Infinity;
    for (let i = 0; i < count; i++) {
      point
        .fromArray(form.path, i * 3)
        .applyMatrix4(body.matrixWorld)
        .project(camera);
      const x = box.left + ((point.x + 1) / 2) * box.width - event.clientX;
      const y = box.top + ((1 - point.y) / 2) * box.height - event.clientY;
      const away = Math.abs(i / (count - 1) - from) * box.height * 0.9;
      const cost = x * x + y * y + away * away;
      if (cost < least) {
        least = cost;
        best = i / (count - 1);
      }
    }
    return best;
  };

  const down = (event: PointerEvent) => {
    if (event.button !== 0 || mode !== 'rest') return;
    const moment = momentUnder(event);
    canvas.setPointerCapture(event.pointerId);
    last = { x: event.clientX, y: event.clientY };
    if (moment === null) {
      mode = 'orbit';
      canvas.style.cursor = 'grabbing';
    } else {
      mode = 'scrub';
      hand.scrub = moment;
      onScrub(moment, false);
    }
    onChange();
  };

  const move = (event: PointerEvent) => {
    if (mode === 'rest') {
      if (event.pointerType === 'mouse') {
        canvas.style.cursor = momentUnder(event) === null ? 'grab' : 'pointer';
      }
      return;
    }
    if (mode === 'orbit') {
      const scale = 3.2 / canvas.clientHeight;
      hand.yaw += (event.clientX - last.x) * scale;
      hand.pitch = THREE.MathUtils.clamp(
        hand.pitch + (event.clientY - last.y) * scale * 0.6,
        LOWEST,
        HIGHEST,
      );
      last = { x: event.clientX, y: event.clientY };
    } else {
      const from = hand.scrub ?? 0;
      const moment =
        form.scrub === 'path' ? momentAlong(event, from) : (momentUnder(event) ?? from);
      hand.scrub = moment;
      onScrub(moment, false);
    }
    onChange();
  };

  const up = () => {
    if (mode === 'scrub' && hand.scrub !== null) onScrub(hand.scrub, true);
    hand.scrub = null;
    mode = 'rest';
    canvas.style.cursor = '';
    onChange();
  };

  canvas.addEventListener('pointerdown', down);
  canvas.addEventListener('pointermove', move);
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  return () => {
    canvas.removeEventListener('pointerdown', down);
    canvas.removeEventListener('pointermove', move);
    canvas.removeEventListener('pointerup', up);
    canvas.removeEventListener('pointercancel', up);
  };
}
