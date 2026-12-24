import { positionAt, type Playback } from '@resonance/shared/room';
import { Player, type PlayerState } from '@/lib/player';
import type { RoomConnection } from './connection';
import { steer } from './steer';

const LOOK = 50;
/** After a start or a jump, the first moments say little about where the sound really is. */
const SETTLE = 150;
/** This long after a start, a small jump goes unnoticed. */
const FRESH = 2500;
/** The middle one of this many looks counts, because single ones are a few milliseconds off. */
const LOOKS = 5;
/** While the host drags, the room is told this often. */
const TELL = 150;
const PATIENCE = 4000;

const middle = (values: number[]) =>
  [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]!;

/**
 * Plays what the room plays. The buttons do not touch the sound: they ask the room, and every
 * browser, this one too, follows what the room says.
 */
export class RoomPlayer extends Player {
  /** Seconds from asking for sound to hearing it. Learned, because every device differs. */
  private static lag = 0.05;
  private looking: ReturnType<typeof setInterval>;
  private starting?: ReturnType<typeof setTimeout>;
  private telling?: ReturnType<typeof setTimeout>;
  private stopHearing: () => void;
  /** What the host just asked for, until the room confirms it. */
  private asked?: Playback;
  /** The start that was already carried out, by its time. */
  private begun = NaN;
  private wanted = false;
  private busy = false;
  private quietUntil = 0;
  private freshUntil = 0;
  private lastDelay = 0;
  private learned = false;
  private looks: number[] = [];
  /** How far the sound is ahead of the room, in seconds. For measuring. */
  ahead = NaN;

  constructor(
    src: string,
    duration: number,
    private piece: string,
    private connection: RoomConnection,
  ) {
    super(src, duration);
    // The device stays on through short pauses, so that a start is quick.
    this.rest = 60_000;
    this.element.preload = 'auto';
    this.element.preservesPitch = false;
    const settle = () => {
      this.quietUntil = performance.now() + SETTLE;
      this.looks = [];
    };
    this.element.addEventListener('playing', settle);
    this.element.addEventListener('seeked', settle);
    let last = connection.getSnapshot().room?.playback;
    this.stopHearing = connection.subscribe(() => {
      const now = connection.getSnapshot().room?.playback;
      if (now === last) return;
      last = now;
      if (!this.telling) this.asked = undefined;
      this.follow();
    });
    this.looking = setInterval(this.follow, LOOK);
    void this.wake().catch(() => {});
    this.follow();
  }

  override get steerable(): boolean {
    return this.connection.leads;
  }

  protected override set(state: PlayerState): void {
    // Short stops, to start again together, are part of playing.
    super.set(state === 'paused' && this.wanted ? 'loading' : state);
  }

  protected override async wake(): Promise<void> {
    // Some browsers never answer when they do not allow sound yet.
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<never>((_, fail) => {
      timer = setTimeout(() => fail(new Error('No sound was allowed.')), PATIENCE);
    });
    await Promise.race([super.wake(), late]).finally(() => clearTimeout(timer));
  }

  /** After the browser refused the sound. Call it from a click. */
  retry(): void {
    this.begun = NaN;
    this.set('loading');
    void this.begin();
  }

  // Everything below, up to follow(), is what the buttons and the hand call.

  override play(): Promise<void> {
    if (this.steerable) this.connection.say({ t: 'play' });
    return Promise.resolve();
  }

  override pause(): void {
    if (this.steerable) this.connection.say({ t: 'pause' });
  }

  override seek(seconds: number): void {
    const playback = this.connection.getSnapshot().room?.playback;
    if (!this.steerable || !playback) return;
    const at = Math.min(this.duration, Math.max(0, seconds));
    const { piece, playing } = playback;
    // Follows the hand at once here. The others hear of it a few times a second.
    this.asked = { piece, playing, at, since: this.connection.clock.now() };
    super.seek(at);
    this.telling ??= setTimeout(() => {
      this.telling = undefined;
      if (!this.asked || !this.connection.say({ t: 'seek', to: this.asked.at })) {
        this.asked = undefined;
      }
    }, TELL);
  }

  private follow = (): void => {
    const { clock } = this.connection;
    const playback = this.asked ?? this.connection.getSnapshot().room?.playback;
    if (!playback || playback.piece?.id !== this.piece || !clock.ready) return;
    if (this.getState() === 'error') return;
    const { element, duration } = this;
    const now = clock.now();
    const target = positionAt(playback, now);
    const over = target >= duration - 0.05;
    this.wanted = playback.playing && !over;

    if (!this.wanted) {
      clearTimeout(this.starting);
      this.ahead = NaN;
      if (!element.paused) super.pause();
      this.place(Math.min(target, duration - 0.02));
      this.set('paused');
      return;
    }
    const wait = playback.since - now;
    if (this.begun === playback.since) {
      if (element.paused) {
        // Something else stopped it, like a headset button or another app.
        if (!this.busy && wait <= 0) void this.begin();
      } else if (wait <= 0) this.correct(target);
      return;
    }
    clearTimeout(this.starting);
    if (wait > 0) {
      if (!element.paused) super.pause();
      this.place(playback.at);
      this.set('loading');
      void this.wake().catch(() => {});
      this.starting = setTimeout(
        () => void this.begin(playback.since),
        Math.max(0, wait - RoomPlayer.lag * 1000),
      );
    } else if (element.paused) void this.begin(playback.since);
    else {
      this.begun = playback.since;
      this.correct(target);
    }
  };

  private place(seconds: number): void {
    if (Math.abs(this.element.currentTime - seconds) > 0.02) super.seek(seconds);
  }

  private async begin(since = this.begun): Promise<void> {
    this.begun = since;
    this.busy = true;
    this.learned = false;
    this.element.playbackRate = 1;
    // The first time, this takes a while. Only then is it known where to begin.
    await this.wake().catch(() => {});
    const playback = this.asked ?? this.connection.getSnapshot().room?.playback;
    if (playback?.playing && playback.since === this.begun) {
      this.place(positionAt(playback, this.connection.clock.now() + RoomPlayer.lag * 1000));
      this.freshUntil = performance.now() + FRESH;
      await super.play();
    }
    this.busy = false;
  }

  /** Compares what is heard here with what the room plays, and makes up the difference. */
  private correct(target: number): void {
    const { element, delay } = this;
    if (this.getState() !== 'playing' || element.seeking) return;
    // Browsers learn their own delay only after a moment. What was seen before that is wrong.
    if (Math.abs(delay - this.lastDelay) > 0.01) this.looks = [];
    this.lastDelay = delay;
    const now = performance.now();
    if (now < this.quietUntil) return;
    this.looks.push(this.time() - target);
    if (this.looks.length < LOOKS) return;
    if (this.looks.length > LOOKS) this.looks.shift();
    this.ahead = middle(this.looks);
    if (!this.learned) {
      this.learned = true;
      RoomPlayer.lag = Math.min(0.3, Math.max(0, RoomPlayer.lag - this.ahead * 0.7));
    }
    const { jump, rate } = steer(this.ahead, element.playbackRate, now < this.freshUntil);
    if (jump) {
      element.playbackRate = 1;
      // Sound that already plays goes on without a gap, and is heard after the usual delay.
      element.currentTime = Math.min(this.duration - 0.02, target + delay);
      this.quietUntil = now + SETTLE;
      this.looks = [];
    } else if (Math.abs(rate - element.playbackRate) > 0.0005) element.playbackRate = rate;
  }

  override dispose(): void {
    clearInterval(this.looking);
    clearTimeout(this.starting);
    clearTimeout(this.telling);
    this.stopHearing();
    super.dispose();
  }
}
