import type { components } from './audio-api.ts';

/** Working name of the product. This is the only place it is written. */
export const PRODUCT_NAME = 'Resonance';

export type Analysis = components['schemas']['Analysis'];
export type Section = components['schemas']['Section'];

export function formatTime(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}
