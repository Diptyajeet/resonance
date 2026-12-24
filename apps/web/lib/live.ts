import { attribute, exp, normalLocal, positionLocal, uniform } from 'three/tsl';

/** Values every material of a piece shares. The frame loop writes them; nothing else does. */
export function createLive() {
  return {
    /** The moment being heard, from 0 to 1. */
    playhead: uniform(0),
    /** How far the light spreads along the form, as a share of the track. */
    spread: uniform(0.04),
    /** Strength of the light at the moment being heard. */
    glow: uniform(1),
    /** Live loudness and live bass, from 0 to 1. */
    level: uniform(0),
    bass: uniform(0),
    /** 0 asleep, 1 awake. */
    awake: uniform(1),
  };
}

export type Live = ReturnType<typeof createLive>;

/** Reads the form's own attributes, plus how close each point is to the moment being heard. */
export function surface(live: Live) {
  // Anti-aliasing reads values slightly outside thin triangles, where depth can fall below
  // zero. Negative glass would amplify light instead of absorbing it, so both are limited.
  const tint = attribute<'vec3'>('tint', 'vec3').clamp(0.02, 1);
  const depth = attribute<'float'>('depth', 'float').max(0);
  const moment = attribute<'float'>('moment', 'float');
  const away = moment.sub(live.playhead).div(live.spread);
  const near = exp(away.mul(away).negate());
  const heard = near.mul(live.glow);
  // The form swells where it is being heard, more for bass, as if the note pushed it out.
  // Thin parts swell less, or they would lose their shape.
  const body = depth.mul(12).clamp(0.1, 1);
  const swell = near.mul(body).mul(live.bass.mul(0.024).add(live.level.mul(0.008)));
  const position = positionLocal.add(normalLocal.mul(swell));
  return { tint, depth, heard, position };
}
