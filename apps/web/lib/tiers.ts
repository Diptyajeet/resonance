export const TIERS = {
  high: { pixelRatio: 2, mirror: 0.6, taps: 24, samples: 4, bloom: true },
  medium: { pixelRatio: 1.5, mirror: 0.35, taps: 14, samples: 4, bloom: true },
  low: { pixelRatio: 1, mirror: 0.2, taps: 8, samples: 0, bloom: false },
} as const;

export type Tier = keyof typeof TIERS;
