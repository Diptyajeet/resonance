import type { Form, Mesh } from './types.ts';

/** Colours kept along the track. Seen from afar, more would not show. */
const SHADES = 32;

/**
 * Packs the simplest level of a form into a few kilobytes, about 1.5 when compressed, so that
 * a gallery can show the real form of every track instead of a stand-in.
 *
 * Layout: vertex count and index count (16 bits each), positions (3 x 8 bits), moments
 * (8 bits), shades (3 x 8 bits, square root), and index steps (16 bits). An index is saved as
 * its difference from the one three places before, which compresses to almost nothing.
 */
export function packDistant({ levels }: Form): Uint8Array {
  const mesh = levels[2];
  const count = mesh.time.length;
  const bytes = new Uint8Array(4 + count * 4 + SHADES * 3 + mesh.index.length * 2);
  const view = new DataView(bytes.buffer);
  view.setUint16(0, count, true);
  view.setUint16(2, mesh.index.length, true);
  let at = 4;
  for (const value of mesh.positions) view.setInt8(at++, Math.round(value * 127));
  for (const value of mesh.time) view.setUint8(at++, Math.round(value * 255));
  for (const value of shadesOf(levels[1])) view.setUint8(at++, Math.round(Math.sqrt(value) * 255));
  mesh.index.forEach((value, i) => {
    view.setInt16(at, value - (mesh.index[i - 3] ?? 0), true);
    at += 2;
  });
  return bytes;
}

/** The colour nearest in time to each of the evenly spaced shades. */
function shadesOf({ time, colours }: Mesh): Float32Array {
  const shades = new Float32Array(SHADES * 3);
  for (let s = 0; s < SHADES; s++) {
    let best = 0;
    time.forEach((value, v) => {
      const wanted = s / (SHADES - 1);
      if (Math.abs(value - wanted) < Math.abs(time[best]! - wanted)) best = v;
    });
    shades.set(colours.subarray(best * 3, best * 3 + 3), s * 3);
  }
  return shades;
}

export interface Distant {
  positions: Float32Array;
  colours: Float32Array;
  index: Uint16Array;
}

export function unpackDistant(bytes: Uint8Array): Distant {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const count = view.getUint16(0, true);
  const positions = Float32Array.from({ length: count * 3 }, (_, i) => view.getInt8(4 + i) / 127);
  const times = 4 + count * 3;
  const shades = times + count;
  const colours = new Float32Array(count * 3);
  for (let v = 0; v < count; v++) {
    const shade = Math.round((view.getUint8(times + v) / 255) * (SHADES - 1)) * 3;
    for (let k = 0; k < 3; k++) {
      colours[v * 3 + k] = (view.getUint8(shades + shade + k) / 255) ** 2;
    }
  }
  const index = new Uint16Array(view.getUint16(2, true));
  const steps = shades + SHADES * 3;
  for (let i = 0; i < index.length; i++) {
    index[i] = view.getInt16(steps + i * 2, true) + (index[i - 3] ?? 0);
  }
  return { positions, colours, index };
}
