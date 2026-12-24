import * as THREE from 'three/webgpu';
import { loadForm } from '../load-form';
import { analysisPath } from '../paths';
import { createEnvironment, FLOOR } from '../room';
import type { Tier } from '../tiers';
import { TILE, type Tile } from '../tiles';
import {
  createDistantMaterial,
  createPoolMaterial,
  createShared,
  MOST_NEAR,
  type Shared,
} from './light';
import { NearMaterials, NearPiece } from './near';
import { buildPools, buildTile, SPACE, standOf, type Stand } from './tile-mesh';

export type FloorPlan = [x: number, y: number, pieces: number][];

/** How many pieces are shown in full, by tier. */
const NEAR: Record<Tier, number> = { high: 8, medium: 6, low: 3 };
const CLOSEST_VIEW = 3.4;
const WIDEST_VIEW = 36;
/** Pieces are only shown in full from closer than this. */
const NEAR_VIEW = 13;
const SIDE = TILE * SPACE;
const LOADS_AT_ONCE = 4;
const EYE = -0.1;
/** Pieces nearer to the camera than this share of the way are not drawn. */
const FRONT = 0.42;

const clamp = THREE.MathUtils.clamp;
const lerp = THREE.MathUtils.lerp;

interface Square {
  key: string;
  x: number;
  z: number;
  state: 'loading' | 'ready' | 'failed';
  stop: AbortController;
  stands: Stand[];
  meshes: THREE.Mesh[];
  arrived: number;
}

export interface WorldEvents {
  onFocus: (stand: Stand | null) => void;
  /** Whether some squares could not be loaded. */
  onTrouble: (trouble: boolean) => void;
  invalidate: () => void;
}

/** The place to look at (on the floor) and how far away the camera is. */
interface View {
  x: number;
  z: number;
  far: number;
}

/**
 * The gallery: which squares of the floor are loaded, which pieces are shown in full, and where
 * the visitor is. Knows nothing about React.
 */
export class World {
  readonly shared: Shared = createShared();
  private squares = new Map<string, Square>();
  private near = new Map<string, NearPiece>();
  private waiting = new Set<string>();
  /** Forms that could not be built. Asking again every frame would help nobody. */
  private refused = new Set<string>();
  private solid = createDistantMaterial(this.shared, false);
  private mirror = createDistantMaterial(this.shared, true);
  private pool = createPoolMaterial(this.shared);
  private materials = new NearMaterials();
  private samples: THREE.Mesh[] = [];
  private lamp = new THREE.DirectionalLight(0xfff6ea, 3.2);
  private environment: THREE.Texture;
  private now: View;
  private aim: View;
  private focused: Stand | null = null;
  /** The piece a flight is going to. Its square may still be loading. */
  private wanted: string | null = null;
  private aspect = 1;
  private trouble = false;
  private stopped = false;
  private labels: HTMLElement[] = [];
  private edges: THREE.Box2;

  constructor(
    private scene: THREE.Scene,
    renderer: THREE.WebGPURenderer,
    private plan: FloorPlan,
    start: { x: number; y: number; far: number },
    private tier: Tier,
    private events: WorldEvents,
  ) {
    this.now = { x: start.x * SPACE, z: start.y * SPACE, far: start.far };
    this.aim = { ...this.now };
    this.edges = new THREE.Box2();
    for (const [x, y] of plan) {
      this.edges.expandByPoint(new THREE.Vector2(x * SIDE, y * SIDE));
      this.edges.expandByPoint(new THREE.Vector2((x + 1) * SIDE, (y + 1) * SIDE));
    }
    this.environment = createEnvironment(renderer);
    scene.environment = this.environment;
    scene.background = new THREE.Color(0x030304);
    scene.add(this.lamp, this.lamp.target);
    this.prepare();
  }

  /** Draws every close material once, where nobody can see it. */
  private prepare() {
    this.samples = this.materials.samples(this.tier !== 'low');
    for (const sample of this.samples) {
      sample.position.set(this.now.x, 0, this.now.z);
      this.scene.add(sample);
    }
  }

  /** Call when the first frames are done. */
  prepared() {
    this.scene.remove(...this.samples);
    this.samples[0]?.geometry.dispose();
    this.samples = [];
  }

  setTier(tier: Tier) {
    this.tier = tier;
    this.events.invalidate();
  }

  setLabels(labels: HTMLElement[]) {
    this.labels = labels;
  }

  // Moving ------------------------------------------------------------------

  /** Half of the height that can be seen at the place being looked at. */
  private halfHeight(far: number, fov: number) {
    return far * Math.tan(THREE.MathUtils.degToRad(fov / 2));
  }

  private static pitch(far: number) {
    const t = clamp(Math.log(far / CLOSEST_VIEW) / Math.log(WIDEST_VIEW / CLOSEST_VIEW), 0, 1);
    return lerp(0.1, 0.37, t);
  }

  private limit(view: View) {
    view.x = clamp(view.x, this.edges.min.x, this.edges.max.x);
    view.z = clamp(view.z, this.edges.min.y, this.edges.max.y);
    view.far = clamp(view.far, CLOSEST_VIEW, WIDEST_VIEW);
  }

  /** Moves over the floor by a distance on the screen, as a share of its height. */
  drag(dx: number, dy: number, held: boolean, fov: number) {
    const size = this.halfHeight(this.now.far, fov) * 2;
    // A finger moving up covers more floor when the camera looks along it.
    const slope = Math.min(3, 1 / Math.sin(World.pitch(this.now.far)));
    // A hand on the glass stops any flight at once.
    if (held) this.aim = { ...this.now };
    this.aim.x -= dx * size;
    this.aim.z -= dy * size * slope;
    this.limit(this.aim);
    if (held) this.now = { ...this.aim };
    this.wanted = null;
    this.events.invalidate();
  }

  /** Steps in the four directions, for keys. */
  walk(dx: number, dz: number) {
    const stride = this.aim.far * 0.35;
    this.aim.x += dx * stride;
    this.aim.z += dz * stride;
    this.limit(this.aim);
    this.wanted = null;
    this.events.invalidate();
  }

  /** Closer (below 1) or farther (above 1), keeping the spot under the pointer in place. */
  zoom(factor: number, under: THREE.Vector3 | null) {
    const before = this.aim.far;
    this.aim.far *= factor;
    this.limit(this.aim);
    if (under && factor < 1) {
      const share = 1 - this.aim.far / before;
      this.aim.x += clamp(under.x - this.aim.x, -before, before) * share;
      this.aim.z += clamp(under.z - this.aim.z, -before, before) * share;
      this.limit(this.aim);
    }
    this.wanted = null;
    this.events.invalidate();
  }

  /** Goes to a piece. `at` is its saved place. */
  visit(id: string, at: { x: number; y: number }, jump: boolean) {
    // A piece is about 2.6 wide with its surroundings. Narrow screens stand farther back.
    const far = clamp(5.7 / Math.min(1, this.aspect * 1.05), CLOSEST_VIEW, NEAR_VIEW - 2);
    this.aim = { x: at.x * SPACE, z: at.y * SPACE, far };
    if (jump) this.now = { ...this.aim };
    this.wanted = id;
    this.events.invalidate();
  }

  stepBack(jump: boolean) {
    this.aim.far = Math.max(this.aim.far, 18);
    if (jump) this.now = { ...this.aim };
    this.wanted = null;
    this.events.invalidate();
  }

  // Asking ------------------------------------------------------------------

  /** The piece that a ray meets first. */
  under(ray: THREE.Ray): Stand | null {
    const middle = new THREE.Vector3();
    const sphere = new THREE.Sphere(middle, 0.95);
    const hit = new THREE.Vector3();
    let best: Stand | null = null;
    let nearest = Infinity;
    for (const { stands } of this.squares.values()) {
      for (const stand of stands) {
        middle.set(stand.x, EYE, stand.z);
        if (!ray.intersectSphere(sphere, hit)) continue;
        const away = hit.distanceToSquared(ray.origin);
        if (away < nearest) [best, nearest] = [stand, away];
      }
    }
    return best;
  }

  /** The piece closest to the middle of the view, for the Enter key. */
  nearest(): Stand | null {
    return this.sorted()[0] ?? null;
  }

  private sorted(): Stand[] {
    const away = ({ x, z }: Stand) => (x - this.now.x) ** 2 + (z - this.now.z) ** 2;
    return [...this.squares.values()]
      .flatMap(({ stands }) => stands)
      .filter((stand) => away(stand) < 400)
      .sort((a, b) => away(a) - away(b));
  }

  get count(): number {
    return [...this.squares.values()].reduce((sum, { stands }) => sum + stands.length, 0);
  }

  get busy(): boolean {
    return (
      this.waiting.size > 0 || [...this.squares.values()].some(({ state }) => state === 'loading')
    );
  }

  // Loading -----------------------------------------------------------------

  retry() {
    for (const square of [...this.squares.values()]) {
      if (square.state === 'failed') this.squares.delete(square.key);
    }
    this.refused.clear();
    this.setTrouble(false);
    this.events.invalidate();
  }

  private setTrouble(trouble: boolean) {
    if (trouble === this.trouble) return;
    this.trouble = trouble;
    this.events.onTrouble(trouble);
  }

  private distanceTo(x: number, z: number, from: View) {
    const dx = Math.max(x * SIDE - from.x, 0, from.x - (x + 1) * SIDE);
    const dz = Math.max(z * SIDE - from.z, 0, from.z - (z + 1) * SIDE);
    return Math.hypot(dx, dz);
  }

  private stream() {
    const reach = this.shared.reach.value;
    let loading = 0;
    for (const square of [...this.squares.values()]) {
      const away = Math.min(
        this.distanceTo(square.x, square.z, this.now),
        this.distanceTo(square.x, square.z, this.aim),
      );
      // Kept a little longer than needed, so turning back costs nothing.
      if (away > reach * 1.3 + SIDE) this.drop(square);
      else if (square.state === 'loading') loading += 1;
    }
    if (loading >= LOADS_AT_ONCE) return;
    const next = this.plan
      .filter(([x, y]) => !this.squares.has(`${x}.${y}`))
      .map(([x, y]) => ({ x, z: y, away: this.distanceTo(x, y, this.aim) }))
      .filter(({ away }) => away < reach)
      .sort((a, b) => a.away - b.away);
    for (const { x, z } of next.slice(0, LOADS_AT_ONCE - loading)) void this.fetch(x, z);
  }

  private async fetch(x: number, z: number) {
    const key = `${x}.${z}`;
    const square: Square = {
      key,
      x,
      z,
      state: 'loading',
      stop: new AbortController(),
      stands: [],
      meshes: [],
      arrived: 0,
    };
    this.squares.set(key, square);
    try {
      const answer = await fetch(`/api/gallery/${key}`, { signal: square.stop.signal });
      if (!answer.ok) throw new Error(`The gallery answered ${answer.status}.`);
      const tile = (await answer.json()) as Tile;
      if (this.stopped || this.squares.get(key) !== square) return;
      square.state = 'ready';
      square.stands = tile.map(standOf);
      if (tile.length) this.build(square, tile);
    } catch (error) {
      if (square.stop.signal.aborted || this.stopped) return;
      console.warn(error);
      square.state = 'failed';
      this.setTrouble(true);
    }
    this.events.invalidate();
  }

  private build(square: Square, tile: Tile) {
    const pieces = buildTile(tile);
    square.meshes = [
      new THREE.Mesh(pieces, this.mirror),
      new THREE.Mesh(buildPools(tile), this.pool),
      new THREE.Mesh(pieces, this.solid),
    ];
    // The mirrored copy lies below the floor, where the geometry's own bounds do not reach.
    const [below, pool] = square.meshes as [THREE.Mesh, THREE.Mesh, THREE.Mesh];
    below.frustumCulled = false;
    pool.renderOrder = 1;
    for (const mesh of square.meshes) {
      mesh.userData.arrived = 0;
      this.scene.add(mesh);
    }
  }

  private drop(square: Square) {
    square.stop.abort();
    for (const mesh of square.meshes) {
      this.scene.remove(mesh);
      mesh.geometry.dispose();
    }
    this.squares.delete(square.key);
  }

  // Close pieces --------------------------------------------------------------

  private chooseNear(moving: boolean) {
    const close =
      this.now.far < NEAR_VIEW
        ? this.sorted()
            .filter(({ z }) => z - this.now.z < this.now.far * FRONT)
            .slice(0, NEAR[this.tier])
        : [];
    const ids = new Set(close.map(({ piece }) => piece.id));
    for (const [id, near] of this.near) near.leaving = !ids.has(id);
    // While flying past, forms would arrive too late to be seen.
    if (moving) return;
    for (const stand of close) {
      const { id } = stand.piece;
      if (this.near.has(id) || this.waiting.has(id) || this.refused.has(id)) continue;
      if (this.near.size + this.waiting.size >= MOST_NEAR) break;
      this.waiting.add(id);
      loadForm({ analysis: analysisPath(stand.piece), family: stand.piece.family })
        .then((form) => {
          if (this.stopped) return;
          const near = new NearPiece(stand, form, this.tier === 'low', this.materials);
          this.near.set(id, near);
          this.scene.add(near.group);
        })
        .catch((error: unknown) => {
          // The small form stays, which is still the right piece.
          this.refused.add(id);
          console.warn(error);
        })
        .finally(() => {
          this.waiting.delete(id);
          if (!this.stopped) this.events.invalidate();
        });
    }
  }

  private chooseFocus() {
    if (this.wanted) {
      const found = this.sorted().find(({ piece }) => piece.id === this.wanted);
      if (!found || found === this.focused) return;
      this.focused = found;
      this.events.onFocus(found);
    } else if (this.focused) {
      const gone = Math.hypot(this.focused.x - this.aim.x, this.focused.z - this.aim.z);
      if (gone < 1.6 && this.aim.far < NEAR_VIEW) return;
      this.focused = null;
      this.events.onFocus(null);
    }
  }

  // Drawing -------------------------------------------------------------------

  /** Advances by one frame. Returns whether another one is needed. */
  step(
    dt: number,
    camera: THREE.PerspectiveCamera,
    size: { width: number; height: number },
  ): boolean {
    this.aspect = size.width / size.height;
    const { now, aim, shared } = this;
    const ease = 1 - Math.exp(-dt * 5);
    now.x += (aim.x - now.x) * ease;
    now.z += (aim.z - now.z) * ease;
    // In steps of equal ratio, so coming closer feels even all the way.
    now.far *= (aim.far / now.far) ** ease;
    const left = Math.hypot(aim.x - now.x, aim.z - now.z) / now.far;
    const moving = left > 0.002 || Math.abs(Math.log(aim.far / now.far)) > 0.002;
    if (!moving) Object.assign(now, aim);

    const pitch = World.pitch(now.far);
    camera.position.set(
      now.x,
      EYE + Math.sin(pitch) * now.far + 0.12,
      now.z + Math.cos(pitch) * now.far,
    );
    camera.lookAt(now.x, EYE - 0.12, now.z);
    this.lamp.position.set(now.x + 1.6, 5, now.z + 2.4);
    this.lamp.target.position.set(now.x, 0, now.z);
    shared.here.value.set(now.x, now.z);
    shared.reach.value = 17 + now.far * 1.3;
    shared.front.value = now.far * FRONT;

    this.stream();
    this.chooseNear(left > 0.25);
    this.chooseFocus();

    let busy = moving;
    for (const square of this.squares.values()) {
      if (square.state !== 'ready' || square.arrived >= 1) continue;
      square.arrived = Math.min(1, square.arrived + dt / 0.9);
      for (const mesh of square.meshes) mesh.userData.arrived = square.arrived;
      busy = true;
    }
    for (const [id, near] of this.near) {
      near.fine = this.tier !== 'low' && !near.leaving && near.stand.piece.id === this.focusId();
      if (near.step(dt, 0.45)) busy = true;
      if (near.leaving && near.amount === 0) {
        this.scene.remove(near.group);
        near.dispose();
        this.near.delete(id);
      }
    }
    const taken = shared.taken.array as THREE.Vector4[];
    const close = [...this.near.values()];
    taken.forEach((spot, i) => {
      const near = close[i];
      if (near) spot.set(near.stand.x, near.stand.z, near.amount, 0);
      else spot.set(0, 0, 0, 0);
    });
    this.placeLabels(camera, size);
    return busy;
  }

  private focusId() {
    return this.focused?.piece.id;
  }

  /** Titles under the pieces close by. The piece in focus has its own label on the page. */
  private placeLabels(camera: THREE.PerspectiveCamera, size: { width: number; height: number }) {
    const close =
      this.now.far < 16
        ? this.sorted()
            .filter((stand) => stand.piece.id !== this.focusId())
            .slice(0, this.labels.length)
        : [];
    const spot = new THREE.Vector3();
    const strength = clamp((16 - this.now.far) / 4, 0, 1);
    this.labels.forEach((label, i) => {
      const stand = close[i];
      if (!stand) {
        label.style.opacity = '0';
        return;
      }
      spot.set(stand.x, FLOOR, stand.z + 0.75).project(camera);
      const left = ((spot.x + 1) / 2) * size.width;
      const top = ((1 - spot.y) / 2) * size.height;
      if (label.textContent !== stand.piece.title) label.textContent = stand.piece.title;
      label.style.transform = `translate(${left.toFixed(1)}px, ${top.toFixed(1)}px) translateX(-50%)`;
      const away = Math.hypot(stand.x - this.now.x, stand.z - this.now.z);
      // The words of the page stand in the lower left corner.
      const inside = left > 60 && left < size.width - 60;
      const clear = inside && (left > 440 || top < size.height - 290);
      const front = stand.z - this.now.z < this.now.far * FRONT;
      const seen = clear && front && Math.abs(spot.x) < 1 && Math.abs(spot.y) < 1 && spot.z < 1;
      label.style.opacity = seen ? String(clamp(1.5 - away / 7, 0, 1) * strength) : '0';
    });
  }

  dispose() {
    this.stopped = true;
    for (const square of [...this.squares.values()]) this.drop(square);
    for (const near of this.near.values()) {
      this.scene.remove(near.group);
      near.dispose();
    }
    this.near.clear();
    this.scene.remove(this.lamp, this.lamp.target);
    this.scene.environment = null;
    this.environment.dispose();
    this.lamp.dispose();
    this.prepared();
    this.materials.dispose();
    for (const material of [this.solid, this.mirror, this.pool]) material.dispose();
  }
}
