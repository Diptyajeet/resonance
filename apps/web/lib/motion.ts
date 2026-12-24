import type { Form } from '@resonance/form';
import * as THREE from 'three/webgpu';
import type { Live } from './live';
import type { Player } from './player';

const clamp = THREE.MathUtils.clamp;
/** Moves towards a target, by the same amount per second at any frame rate. */
const settle = (from: number, to: number, speed: number, dt: number) =>
  to + (from - to) * Math.exp(-speed * dt);

/** What the visitor's hand is doing. Written by pointer events, read by the frame loop. */
export interface Hand {
  yaw: number;
  pitch: number;
  /** The moment under the finger while scrubbing. */
  scrub: number | null;
}

export interface Still {
  moment: number;
  duration: number;
}

/** The state behind a piece's movement. The only time it knows is the player's. */
export class Motion {
  /** The moment the light is on, from 0 to 1. */
  shown: number;
  private turned: number;
  private idle = 0;
  private glow = 1;
  private level = 0;
  private bass = 0;
  private awake: number;
  private pitch = 0;
  private yaw = 0;

  constructor(
    private form: Form,
    still: Still,
    private live: Live,
    private quiet: boolean,
    private player?: Player,
  ) {
    this.shown = still.moment;
    this.turned = this.angleAt(still.moment);
    this.awake = player ? 0.62 : 1;
    live.spread.value = clamp(2.8 / still.duration, 0.012, 0.045);
    this.apply();
  }

  private angleAt(moment: number): number {
    const { turn } = this.form;
    const x = clamp(moment, 0, 1) * (turn.length - 1);
    const i = Math.min(turn.length - 2, Math.floor(x));
    // Slightly to one side, so the piece is seen in depth and never flat on.
    return THREE.MathUtils.lerp(turn[i]!, turn[i + 1]!, x - i) + 0.35;
  }

  private apply() {
    this.live.playhead.value = this.shown;
    this.live.glow.value = this.glow;
    this.live.level.value = this.level;
    this.live.bass.value = this.bass;
    this.live.awake.value = this.awake;
  }

  /** Advances by one frame. Returns whether another frame is needed. */
  step(dt: number, hand: Hand): boolean {
    const { player, quiet } = this;
    const state = player?.getState() ?? 'idle';
    const playing = state === 'playing';
    const started = state !== 'idle';
    const target = hand.scrub ?? (player && started ? player.time() / player.duration : this.shown);

    // A jump to another moment fades out and in again. A light racing along the form would say
    // that the music did too. Under a finger, the light simply follows.
    if (hand.scrub !== null || Math.abs(target - this.shown) < 0.03) {
      this.shown = target;
      this.glow = settle(this.glow, 1, 5, dt);
    } else {
      this.glow = Math.max(0, this.glow - dt * 6);
      if (this.glow === 0) this.shown = target;
    }

    // Rises in about 50 ms and falls in about 300, which keeps changes far below flashing.
    const heard = player?.reading();
    const level = heard ? clamp((heard.low + heard.mid + heard.high) * 2.6, 0, 1) : 0;
    const bass = heard ? clamp(heard.low * 4.5, 0, 1) : 0;
    this.level = settle(this.level, level, level > this.level ? 20 : 3.4, dt);
    this.bass = settle(this.bass, quiet ? 0 : bass, bass > this.bass ? 24 : 4.5, dt);
    const awake = !player || started ? (playing || hand.scrub !== null ? 1 : 0.8) : 0.62;
    this.awake = settle(this.awake, awake, 1.6, dt);

    // While a finger is on the form, the form holds still under it.
    if (!quiet && hand.scrub === null) {
      if (started) {
        this.turned = settle(this.turned, this.angleAt(this.shown), 1.8, dt);
        const whole = Math.round(this.idle / (Math.PI * 2)) * Math.PI * 2;
        this.idle = settle(this.idle, whole, 1.2, dt);
      } else if (player) {
        this.idle += dt * 0.1;
      }
    }
    this.yaw = settle(this.yaw, hand.yaw, 16, dt);
    this.pitch = settle(this.pitch, hand.pitch, 16, dt);
    this.apply();

    const moving =
      Math.abs(this.yaw - hand.yaw) + Math.abs(this.pitch - hand.pitch) > 1e-3 ||
      Math.abs(this.awake - awake) > 0.004 ||
      this.level > 0.004 ||
      this.glow < 0.996 ||
      (started && !quiet && Math.abs(this.turned - this.angleAt(this.shown)) > 1e-3);
    return playing || hand.scrub !== null || (!!player && !started && !quiet) || moving;
  }

  get angle(): number {
    return this.turned + this.idle + this.yaw;
  }

  get tilt(): number {
    return this.pitch;
  }

  get wakefulness(): number {
    return this.awake;
  }
}
