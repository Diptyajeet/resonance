import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { fxaa } from 'three/addons/tsl/display/FXAANode.js';
import { pass, renderOutput } from 'three/tsl';
import * as THREE from 'three/webgpu';
import { webgpuIsEmulated } from './emulated';
import { TIERS, type Tier } from './tiers';

export async function createRenderer(
  canvas: HTMLCanvasElement,
  tier: Tier,
  forceWebGL: boolean,
): Promise<THREE.WebGPURenderer> {
  // Low smooths edges in the renderer itself, which can only be chosen when it is created.
  const antialias = !TIERS[tier].post;
  const renderer = new THREE.WebGPURenderer({
    canvas,
    antialias,
    forceWebGL: forceWebGL || (await webgpuIsEmulated()),
  });
  await renderer.init();
  renderer.toneMapping = THREE.AgXToneMapping;
  renderer.toneMappingExposure = 1.15;
  return renderer;
}

/** A trace of glow and smooth edges. Null on Low, which draws straight to the screen. */
export function createPipeline(
  renderer: THREE.WebGPURenderer,
  scene: THREE.Scene,
  camera: THREE.Camera,
  tier: Tier,
): THREE.RenderPipeline | null {
  const { post, samples } = TIERS[tier];
  if (!post) return null;
  const view = pass(scene, camera, { samples });
  const image = view.getTextureNode();
  const pipeline = new THREE.RenderPipeline(renderer);
  // Smoothing works on final screen colours, so tone mapping has to happen before it.
  pipeline.outputColorTransform = false;
  pipeline.outputNode = fxaa(renderOutput(image.add(bloom(image, 0.14, 0.5, 0.9))));
  return pipeline;
}
