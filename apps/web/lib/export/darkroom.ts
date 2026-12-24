import type { Form } from '@resonance/form';
import { uniform } from 'three/tsl';
import * as THREE from 'three/webgpu';
import type { Piece } from '@/components/scene';
import { materialOf } from '../describe';
import { createLive } from '../live';
import { createMaterial, toGeometry } from '../materials';
import { Motion } from '../motion';
import { createPipeline, createRenderer } from '../render';
import { createBackdrop, createEnvironment, createFloor, NOT_MIRRORED } from '../room';
import { aim, standOf } from '../stand';
import { TIERS } from '../tiers';

export interface Darkroom {
  canvas: HTMLCanvasElement;
  /**
   * Lights a moment from 0 to 1. The piece stands as it does at the moment `facing`, turned by
   * some more.
   */
  draw(moment: number, facing?: number, turned?: number): void;
  dispose(): void;
}

/** The same room as on the page, drawn once more out of sight, at any size and on High. */
export async function openDarkroom(
  form: Form,
  piece: Piece,
  width: number,
  height: number,
): Promise<Darkroom> {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const renderer = await createRenderer(canvas, 'high', false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.setPixelRatio(1);
  renderer.setSize(width, height, false);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(26, width / height, 0.1, 80);
  aim(camera, { width, height }, 1, 0);
  camera.updateProjectionMatrix();
  const light = uniform(1);
  const environment = createEnvironment(renderer);
  scene.environment = environment;
  const lamp = new THREE.SpotLight(0xffffff, 70, 0, 0.4, 0.9);
  lamp.position.set(1.6, 5, 2.4);
  const { mirror, taps } = TIERS.high;
  const floor = createFloor(light, mirror, taps);
  const backdrop = createBackdrop(light);
  camera.layers.enable(NOT_MIRRORED);
  floor.prepare(camera);
  scene.add(lamp, lamp.target, backdrop, floor.mesh, floor.target);

  const live = createLive();
  const geometry = toGeometry(form.levels[0]);
  const materials = createMaterial(materialOf(form.family, piece.material ?? null), live);
  const { mount, height: rise } = standOf(form);
  const body = new THREE.Group();
  body.position.y = rise;
  materials.forEach((material, i) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.renderOrder = i + 1;
    mesh.frustumCulled = false;
    body.add(mesh);
  });
  // A pin turns with the piece it holds. A plinth stands still.
  (form.stand === 'pin' ? body : scene).add(mount);
  scene.add(body);
  const pipeline = createPipeline(renderer, scene, camera, 'high');

  const { duration } = piece;
  const draw = (moment: number, facing = moment, turned = 0) => {
    body.rotation.y = new Motion(form, { moment: facing, duration }, live, true).angle + turned;
    // Sets the light, which the line above has set for another moment.
    new Motion(form, { moment, duration }, live, true);
    if (pipeline) pipeline.render();
    else renderer.render(scene, camera);
  };
  // The first pictures are drawn while materials are still being prepared.
  for (let i = 0; i < 3; i++) {
    draw(piece.moment);
    await new Promise(requestAnimationFrame);
  }

  return {
    canvas,
    draw,
    dispose() {
      pipeline?.dispose();
      floor.dispose();
      environment.dispose();
      scene.traverse((item) => {
        if (!(item instanceof THREE.Mesh)) return;
        item.geometry.dispose();
        for (const material of [item.material].flat()) material.dispose();
      });
      renderer.dispose();
    },
  };
}
