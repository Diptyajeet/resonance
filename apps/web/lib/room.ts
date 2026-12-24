import * as THREE from 'three/webgpu';
import {
  Fn,
  color,
  length,
  mix,
  positionWorld,
  reflector,
  smoothstep,
  uv,
  vec2,
  vec4,
} from 'three/tsl';

export const FLOOR = -1.16;

/** Light cards around the piece, as in a photographer's studio. The glass shows them as edges. */
export function createEnvironment(renderer: THREE.WebGPURenderer): THREE.Texture {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x020202);
  const card = (
    width: number,
    height: number,
    at: [number, number, number],
    strength: number,
    tone = 0xffffff,
  ) => {
    const material = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
    material.color.set(tone).multiplyScalar(strength);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), material);
    mesh.position.set(...at);
    mesh.lookAt(0, 0, 0);
    scene.add(mesh);
  };
  card(5, 2.2, [1.5, 7, 1.5], 9, 0xfff3e2); // key, above
  card(0.8, 7, [-6, 1.5, 1.5], 5, 0xe6efff); // tall strip, left
  card(0.35, 6, [5.5, 1, 3.5], 5, 0xfff3e2); // thin strip, right
  card(5, 1.6, [0, 1.6, -7], 2.4, 0xf2f5ff); // low glow, behind
  const generator = new THREE.PMREMGenerator(renderer);
  const target = generator.fromScene(scene, 0.015, 0.1, 40, { size: 512 });
  generator.dispose();
  scene.traverse((item) => {
    if (item instanceof THREE.Mesh) {
      item.geometry.dispose();
      item.material.dispose();
    }
  });
  return target.texture;
}

/** A wall of near-darkness with one soft pool of light, so the glass has something to bend. */
export function createBackdrop(): THREE.Mesh {
  const material = new THREE.MeshBasicNodeMaterial({ depthWrite: false });
  const from = uv().sub(vec2(0.5, 0.36)).mul(vec2(1.7, 1.15));
  const pool = smoothstep(0.4, 0, length(from)).pow(2);
  material.colorNode = mix(color(0x020203), color(0x5a5c60), pool);
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(22, 12), material);
  mesh.position.set(0, FLOOR + 5, -5);
  return mesh;
}

/** Dark polished stone. Reflections soften with distance from what they reflect. */
export function createFloor(resolution: number, taps: number) {
  const mirror = reflector({ resolutionScale: resolution, bounces: false });
  mirror.target.rotateX(-Math.PI / 2);
  mirror.target.position.y = FLOOR;

  const material = new THREE.MeshBasicNodeMaterial();
  const centre = length(positionWorld.xz);
  material.colorNode = Fn(() => {
    // A golden-angle spiral of samples, stretched upright as real worn stone does.
    const sum = vec4(0).toVar();
    for (let i = 0; i < taps; i++) {
      const reach = Math.sqrt((i + 0.5) / taps);
      const angle = i * 2.39996;
      const shift = vec2(Math.cos(angle) * reach * 0.012, Math.sin(angle) * reach * 0.03);
      sum.addAssign(mirror.sample(mirror.uvNode!.add(shift)));
    }
    const seen = sum.div(taps).rgb;
    const pool = smoothstep(3.4, 0, centre).pow(2).mul(0.028);
    const fade = smoothstep(7, 1, centre);
    return vec4(seen.mul(0.5).mul(fade).add(color(0xd9dde6).mul(pool)).add(0.0012), 1);
  })();
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = FLOOR;
  return { mesh, target: mirror.target, dispose: () => mirror.dispose() };
}

/** A thin steel pin and foot, as museums use to hold small pieces in the air. */
export function createMount(touch: THREE.Vector3): THREE.Group {
  const group = new THREE.Group();
  const steel = new THREE.MeshStandardNodeMaterial({
    color: 0x24221f,
    metalness: 1,
    roughness: 0.42,
  });
  const height = touch.y - FLOOR;
  const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, height, 16), steel);
  pin.position.set(touch.x, FLOOR + height / 2, touch.z);
  const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.155, 0.03, 96), steel);
  foot.position.set(touch.x, FLOOR + 0.015, touch.z);
  group.add(pin, foot);
  return group;
}
