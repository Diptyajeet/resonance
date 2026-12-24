import { FIELDS, Ring, ringBytes, SLOTS, type Reading } from './ring';

export type PlayerState = 'idle' | 'loading' | 'playing' | 'paused' | 'error';

/** After the next picture, or soon if the tab draws none. */
const drawn = () =>
  new Promise<void>((done) => {
    const late = setTimeout(done, 100);
    requestAnimationFrame(() => {
      clearTimeout(late);
      setTimeout(done);
    });
  });

/**
 * Plays one track. Its clock is the audio clock: everything drawn reads `time()` and nothing
 * keeps a count of its own.
 */
export class Player {
  readonly element: HTMLAudioElement;
  private context?: AudioContext;
  private connecting?: Promise<AudioContext>;
  private meter?: AudioWorkletNode;
  private ring?: Ring;
  private listeners = new Set<() => void>();
  private sleep?: ReturnType<typeof setTimeout>;
  private state: PlayerState = 'idle';
  private gone = false;
  /** How long the audio device stays on after a pause, in milliseconds. */
  protected rest = 300;

  constructor(
    src: string,
    readonly duration: number,
    /** "none" asks for nothing before it is played. */
    preload: 'metadata' | 'none' = 'metadata',
  ) {
    this.element = new Audio();
    this.element.preload = preload;
    // Uploaded tracks live on another origin. Without this, their sound could not be measured.
    this.element.crossOrigin = 'anonymous';
    this.element.src = src;
    const on = (event: string, state: PlayerState) =>
      this.element.addEventListener(event, () => this.set(state));
    on('playing', 'playing');
    on('waiting', 'loading');
    on('pause', 'paused');
    on('error', 'error');
    this.element.addEventListener('seeked', () => this.notify());
  }

  getState = (): PlayerState => this.state;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  private notify() {
    for (const listener of this.listeners) listener();
  }

  protected set(state: PlayerState) {
    if (state === this.state) return;
    this.state = state;
    clearTimeout(this.sleep);
    if (state === 'paused') {
      // Let the last sound leave the speakers, then stop using the audio device.
      this.sleep = setTimeout(() => void this.context?.suspend(), this.rest);
    }
    this.notify();
  }

  /** How the live readings arrive. Useful to know when something looks slow. */
  get transport(): 'shared' | 'messages' | 'none' {
    if (!this.ring) return 'none';
    return this.ring.memory instanceof ArrayBuffer ? 'messages' : 'shared';
  }

  /** Time between the audio clock and the listener's ears, in seconds. */
  protected get delay(): number {
    const { context } = this;
    if (!context || this.state !== 'playing') return 0;
    // Some browsers have no estimate of the output delay.
    return (context.outputLatency || 0) + context.baseLatency;
  }

  /** The moment being heard now, in seconds. */
  time(): number {
    return Math.min(this.duration, Math.max(0, this.element.currentTime - this.delay));
  }

  /** The same moment on the audio device's own clock, which live readings are marked with. */
  heardAt(): number {
    return this.context ? this.context.currentTime - this.delay : 0;
  }

  /** The live sound at the moment being heard. */
  reading(): Reading | undefined {
    if (this.state !== 'playing') return undefined;
    return this.ring?.read(this.heardAt());
  }

  /** Whether this visitor may move through the music. */
  get steerable(): boolean {
    return true;
  }

  /** Turns the audio device on, which takes a moment the first time. */
  protected async wake(): Promise<void> {
    this.connecting ??= this.connect();
    const context = await this.connecting;
    if (this.gone) return void context.close();
    this.context = context;
    await context.resume();
  }

  /** Call from a click or key press: browsers allow sound only after one. */
  async play(): Promise<void> {
    clearTimeout(this.sleep);
    if (this.state === 'error') this.element.load();
    this.set('loading');
    try {
      // Opening the sound device can block for a third of a second. The button answers first.
      if (!this.connecting) await drawn();
      if (this.gone) return;
      await this.wake();
      // It may have been paused meanwhile.
      if (this.gone || this.state === 'paused') return;
      if (this.element.ended || this.time() >= this.duration - 0.05) this.element.currentTime = 0;
      await this.element.play();
    } catch (error) {
      // Pausing while a track is still loading rejects play(). That is not a fault.
      if (error instanceof DOMException && error.name === 'AbortError') return;
      console.warn('The track could not be played.', error);
      this.set('error');
    }
  }

  pause(): void {
    this.element.pause();
    if (this.state === 'loading') this.set('paused');
  }

  toggle(): void {
    if (this.state === 'playing' || this.state === 'loading') this.pause();
    else void this.play();
  }

  seek(seconds: number): void {
    this.element.currentTime = Math.min(this.duration - 0.02, Math.max(0, seconds));
    this.notify();
  }

  private async connect(): Promise<AudioContext> {
    const context = new AudioContext({ latencyHint: 'interactive' });
    const source = context.createMediaElementSource(this.element);
    source.connect(context.destination);
    try {
      await context.audioWorklet.addModule('/audio/meter.worklet.js');
      const shared = globalThis.crossOriginIsolated;
      const memory = shared ? new SharedArrayBuffer(ringBytes()) : new ArrayBuffer(ringBytes());
      const ring = new Ring(memory);
      const meter = new AudioWorkletNode(context, 'meter', {
        numberOfOutputs: 0,
        processorOptions: { memory: shared ? memory : null, slots: SLOTS },
      });
      meter.port.onmessage = ({ data }: MessageEvent<number[]>) => {
        if (data.length === FIELDS) ring.write(data);
      };
      source.connect(meter);
      this.ring = ring;
      this.meter = meter;
    } catch (error) {
      // The planned movement needs no live readings, so the music still plays.
      console.warn('Live movement is off, because the sound meter could not start.', error);
    }
    return context;
  }

  dispose(): void {
    this.gone = true;
    clearTimeout(this.sleep);
    this.listeners.clear();
    this.element.pause();
    this.element.removeAttribute('src');
    this.element.load();
    this.meter?.port.postMessage('stop');
    void this.context?.close();
  }
}
