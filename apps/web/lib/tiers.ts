export const TIERS = {
  high: { pixelRatio: 2, mirror: 0.6, taps: 24, samples: 4, post: true },
  medium: { pixelRatio: 1.5, mirror: 0.35, taps: 14, samples: 4, post: true },
  low: { pixelRatio: 1, mirror: 0, taps: 0, samples: 0, post: false },
} as const;

export type Tier = keyof typeof TIERS;
/** What a visitor can ask for. "still" shows pictures and never starts 3D. */
export type Quality = 'auto' | Tier | 'still';

export const QUALITIES: { value: Quality; label: string }[] = [
  { value: 'auto', label: 'Automatic' },
  { value: 'high', label: 'High' },
  { value: 'medium', label: 'Medium' },
  { value: 'low', label: 'Low' },
  { value: 'still', label: 'Still picture' },
];

export const isQuality = (value: unknown): value is Quality =>
  QUALITIES.some((quality) => quality.value === value);

const STEPS_DOWN: Record<Tier, Tier | null> = { high: 'medium', medium: 'low', low: null };

/**
 * Watches frame times and says when to step down. It never steps up while running: a browser
 * hides spare time behind the screen's refresh rate, so going up would be a guess.
 */
export class Governor {
  private slow = 0;
  private seen = 0;

  /** Takes the last frame's length in milliseconds. Returns the lower tier when it is time. */
  watch(tier: Tier, frame: number): Tier | null {
    // A long gap is a hidden tab or a page still loading, not slow drawing.
    if (frame > 400) return null;
    this.seen += 1;
    // 45 frames a second is the floor, which is 22 ms.
    if (frame > 24) this.slow += 1;
    if (this.seen < 90) return null;
    const share = this.slow / this.seen;
    this.seen = 0;
    this.slow = 0;
    return share > 0.4 ? STEPS_DOWN[tier] : null;
  }
}

/** High needs a graphics card of its own. Time for one frame at Medium shows if there is one. */
export const roomForHigh = (gpuMilliseconds: number): boolean => gpuMilliseconds < 3.5;
