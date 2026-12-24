import * as THREE from 'three/webgpu';
import {
  Fn,
  color,
  cos,
  interleavedGradientNoise,
  length,
  mix,
  positionWorld,
  reflector,
  screenCoordinate,
  sin,
  smoothstep,
  uniform,
  uv,
  vec2,
  vec4,
} from 'three/tsl';

export const FLOOR = -1.16;
/** For points of light so small that the floor's blur would tear them into grains. */
export const NOT_MIRRORED = 1;

/** How awake the room is, from 0 to 1. */
type Light = ReturnType<typeof uniform<'float', number>>;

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
export function createBackdrop(light: Light): THREE.Mesh {
  const material = new THREE.MeshBasicNodeMaterial({ depthWrite: false });
  const from = uv().sub(vec2(0.5, 0.2)).mul(vec2(2.1, 1.35));
  // The wall sinks into shadow before it meets the floor, so no line cuts behind the piece.
  const pool = smoothstep(0.4, 0, length(from))
    .pow(2)
    .mul(smoothstep(0.075, 0.25, uv().y));
  material.colorNode = mix(color(0x030304), color(0x46474a), pool.mul(light));
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(22, 12), material);
  mesh.position.set(0, FLOOR + 5, -5);
  return mesh;
}

/** Dark polished stone. Reflections soften with distance from what they reflect. */
export function createFloor(light: Light, resolution: number, taps: number) {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(200, 200));
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = FLOOR;
  const pool = smoothstep(3.4, 0, length(positionWorld.xz)).pow(2).mul(0.012).mul(light);
  const stone = color(0xd9dde6).mul(pool).add(0.0012);
  if (taps === 0) {
    const plain = new THREE.MeshBasicNodeMaterial();
    plain.colorNode = stone;
    mesh.material = plain;
    return {
      mesh,
      target: new THREE.Object3D(),
      prepare: () => {},
      dispose: () => plain.dispose(),
    };
  }
  const mirror = reflector({ resolutionScale: resolution, bounces: false });
  mirror.target.rotateX(-Math.PI / 2);
  mirror.target.position.y = FLOOR;

  const material = new THREE.MeshBasicNodeMaterial();
  const centre = length(positionWorld.xz);
  material.colorNode = Fn(() => {
    // A golden-angle spiral of samples, stretched upright as real worn stone does.
    // Each pixel turns the spiral by its own amount, which trades ghost copies for fine grain.
    const spin = interleavedGradientNoise(screenCoordinate.xy)
      .mul(Math.PI * 2)
      .toVar();
    const sum = vec4(0).toVar();
    for (let i = 0; i < taps; i++) {
      const reach = Math.sqrt((i + 0.5) / taps);
      const angle = spin.add(i * 2.39996);
      const shift = vec2(cos(angle).mul(reach * 0.011), sin(angle).mul(reach * 0.026));
      // Limited, or a single bright glint would scatter into visible dots.
      sum.addAssign(mirror.sample(mirror.uvNode!.add(shift)).min(0.9));
    }
    const seen = sum.div(taps).rgb;
    const fade = smoothstep(7, 1, centre);
    return vec4(seen.mul(0.36).mul(fade).add(stone), 1);
  })();
  mesh.material = material;
  return {
    mesh,
    target: mirror.target,
    /** Tells the mirror's own camera what to leave out. */
    prepare: (camera: THREE.Camera) =>
      mirror.reflector.getVirtualCamera(camera).layers.disable(NOT_MIRRORED),
    dispose: () => {
      mirror.dispose();
      material.dispose();
    },
  };
}

/** A thin steel pin and foot, as museums use to hold small pieces in the air. */
export function createMount(touch: THREE.Vector3): THREE.Group {
  const group = new THREE.Group();
  const steel = new THREE.MeshStandardNodeMaterial({
    color: 0x8d8880,
    metalness: 1,
    roughness: 0.42,
  });
  const dark = steel.clone();
  dark.color.set(0x1d1b19);
  // The foot stands under the middle, so it stays still while the piece turns. The pin leans
  // out to meet pieces that carry their weight to one side.
  const base = new THREE.Vector3(0, FLOOR, 0);
  const lean = touch.clone().sub(base);
  const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, lean.length(), 16), steel);
  pin.position.copy(base).addScaledVector(lean, 0.5);
  pin.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), lean.normalize());
  const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.155, 0.03, 96), dark);
  foot.position.y = FLOOR + 0.015;
  group.add(pin, foot);
  return group;
}

export const PLINTH = 0.05;

/** A low dark block under pieces that stand on their own weight. */
export function createPlinth(): THREE.Group {
  const group = new THREE.Group();
  const dark = new THREE.MeshStandardNodeMaterial({
    color: 0x1d1b19,
    metalness: 1,
    roughness: 0.42,
  });
  const block = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.63, PLINTH, 128), dark);
  block.position.y = FLOOR + PLINTH / 2;
  group.add(block);
  return group;
}
