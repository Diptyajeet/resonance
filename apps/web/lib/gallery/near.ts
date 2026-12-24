import type { Form } from '@resonance/form';
import { interleavedGradientNoise, screenCoordinate, uniform } from 'three/tsl';
import * as THREE from 'three/webgpu';
import { materialOf } from '../describe';
import { createLive } from '../live';
import { createMaterial, simpleGlass, toGeometry, type Material } from '../materials';
import { FLOOR, PLINTH } from '../room';
import type { Stand } from './tile-mesh';

const settle = (from: number, to: number, seconds: number, dt: number) =>
  Math.min(
    1,
    Math.max(0, from + Math.sign(to - from) * Math.min(Math.abs(to - from), dt / seconds)),
  );

/** How far a piece has taken over, read from the mesh that is being drawn. */
const share = (name: 'shown' | 'fine') =>
  uniform(0).onObjectUpdate(({ object }) => (object?.userData[name] as number | undefined) ?? 0);

/**
 * The real materials, one set for all pieces close by. A graphics card needs up to half a second
 * to prepare a new material, so they are made and drawn once before the gallery is shown.
 */
export class NearMaterials {
  /** Glass here carries light but does not bend it, which would draw the whole room again. */
  readonly plain: Record<Material, THREE.NodeMaterial>;
  /** Glass that bends light, for the piece in focus. */
  readonly fullGlass: THREE.NodeMaterial[];

  constructor() {
    const live = createLive();
    live.glow.value = 0;
    const [metal] = createMaterial('metal', live);
    const [stone] = createMaterial('stone', live);
    const [ink] = createMaterial('ink', live);
    this.plain = { glass: simpleGlass(live), metal: metal!, stone: stone!, ink: ink! };
    this.fullGlass = createMaterial('glass', live);
    const noise = interleavedGradientNoise(screenCoordinate.xy);
    for (const material of Object.values(this.plain)) {
      material.maskNode = noise.lessThan(share('shown')).and(noise.greaterThanEqual(share('fine')));
    }
    for (const material of this.fullGlass) material.maskNode = noise.lessThan(share('fine'));
  }

  /** Triangles too small to see, one for each material, to have everything ready. */
  samples(withFullGlass: boolean): THREE.Mesh[] {
    const geometry = new THREE.BufferGeometry();
    const zeros = (size: number) => new THREE.BufferAttribute(new Float32Array(3 * size), size);
    for (const name of ['position', 'normal', 'tint']) geometry.setAttribute(name, zeros(3));
    for (const name of ['moment', 'depth']) geometry.setAttribute(name, zeros(1));
    geometry.setIndex(new THREE.BufferAttribute(new Uint32Array([0, 1, 2]), 1));
    const all = [...Object.values(this.plain), ...(withFullGlass ? this.fullGlass : [])];
    return all.map((material) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.frustumCulled = false;
      return mesh;
    });
  }

  dispose() {
    for (const material of [...Object.values(this.plain), ...this.fullGlass]) material.dispose();
  }
}

/** A piece close to the visitor, in its real material. */
export class NearPiece {
  readonly group = new THREE.Group();
  /** How far it has taken over from the small form. */
  amount = 0;
  leaving = false;
  /** Only the piece in focus gets glass that bends light. */
  fine = false;
  private fineAmount = 0;
  private geometry: THREE.BufferGeometry;
  private plain: THREE.Mesh;
  private full: THREE.Mesh[] = [];
  private isGlass: boolean;

  constructor(
    readonly stand: Stand,
    form: Form,
    simple: boolean,
    private materials: NearMaterials,
  ) {
    let low = 0;
    if (form.stand === 'base') {
      const { positions } = form.levels[1];
      for (let i = 1; i < positions.length; i += 3) low = Math.min(low, positions[i]!);
    }
    const lift = form.stand === 'base' ? FLOOR + PLINTH - low : 0;
    this.group.position.set(stand.x, lift, stand.z);
    const kind = materialOf(stand.piece.family, stand.piece.material);
    this.isGlass = kind === 'glass';
    this.geometry = toGeometry(form.levels[simple ? 1 : 0]);
    this.plain = new THREE.Mesh(this.geometry, materials.plain[kind]);
    this.group.add(this.plain);
  }

  /** Returns whether another frame is needed. */
  step(dt: number, seconds: number): boolean {
    const before = this.amount + this.fineAmount;
    this.amount = settle(this.amount, this.leaving ? 0 : 1, seconds, dt);
    const fine = this.fine && this.isGlass;
    this.fineAmount = settle(this.fineAmount, fine ? 1 : 0, seconds, dt);
    if (this.fineAmount > 0 && !this.full.length) {
      this.full = this.materials.fullGlass.map((material, i) => {
        const mesh = new THREE.Mesh(this.geometry, material);
        mesh.renderOrder = i + 1;
        return mesh;
      });
      this.group.add(...this.full);
    } else if (this.fineAmount === 0 && this.full.length) {
      this.group.remove(...this.full);
      this.full = [];
    }
    for (const mesh of [this.plain, ...this.full]) {
      mesh.userData.shown = this.amount;
      mesh.userData.fine = this.fineAmount;
    }
    this.plain.visible = this.fineAmount < 1;
    return before !== this.amount + this.fineAmount;
  }

  dispose() {
    this.geometry.dispose();
  }
}
