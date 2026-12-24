import type { Analysis } from '@resonance/shared';
import { clamp, mix, smooth, span } from './maths.ts';

/** Position of a note on the circle of fifths. Notes that sound related sit side by side. */
const fifth = (note: number): number => ((note * 7) % 12) / 12;

function oklchToLinear(l: number, c: number, turns: number): [number, number, number] {
  const a = c * Math.cos(turns * 2 * Math.PI);
  const b = c * Math.sin(turns * 2 * Math.PI);
  const x = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const y = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const z = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    clamp(4.0767416621 * x - 3.3077115913 * y + 0.2309699292 * z),
    clamp(-1.2684380046 * x + 2.6097574011 * y - 0.3413193965 * z),
    clamp(-0.0041960863 * x - 0.7034186147 * y + 1.707614701 * z),
  ];
}

/** Middle of the track's notes on the circle of fifths: its home colour. */
export function homeHue(analysis: Analysis): number {
  let x = 0;
  let y = 0;
  analysis.harmony.chroma.forEach((weight, note) => {
    const angle = fifth(note) * 2 * Math.PI;
    x += weight ** 2 * Math.cos(angle);
    y += weight ** 2 * Math.sin(angle);
  });
  return Math.atan2(y, x) / (2 * Math.PI);
}

/** Turns the wheel so common keys land on pigments glassmakers use: rose, amber, cobalt. */
const WHEEL = -0.045;

/** Linear RGB along the track. Notes set the hue, clear pitch the depth, brightness the light. */
export function colourAlong(analysis: Analysis, length: number): Float64Array {
  const { curves } = analysis;
  const home = homeHue(analysis);
  const lean = curves.pitch.map((note, i) => {
    const away = fifth(note) - home;
    return (away - Math.round(away)) * curves.pitchClarity[i]!;
  });
  // About one bar of softness, so chords colour the glass but single notes do not stripe it.
  const width = clamp(3 / analysis.source.duration, 0.012, 0.06);
  const hue = smooth(lean, length, width);
  const clear = smooth(curves.pitchClarity, length, width);
  const bright = smooth(curves.brightness, length, width);
  const out = new Float64Array(length * 3);
  for (let i = 0; i < length; i++) {
    const light = mix(0.6, 0.82, span(bright[i]!, 0.3, 0.65));
    const depth = mix(0.04, 0.125, span(clear[i]!, 0.1, 0.6));
    out.set(oklchToLinear(light, depth, WHEEL + home + hue[i]! * 0.9), i * 3);
  }
  return out;
}
