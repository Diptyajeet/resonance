/** What a visitor can hear, measured from 0 to 1 except for the tempo. */
export interface Traits {
  /** Null when the pulse is unclear. */
  tempo: number | null;
  key: string;
  keyClear: boolean;
  brightness: number;
  roughness: number;
  percussive: number;
}

/** Twice or half as fast counts as the same tempo, because listeners hear it that way. */
const tempoGap = (a: number, b: number) => {
  const octaves = Math.abs(Math.log2(a / b));
  return Math.abs(octaves - Math.round(octaves));
};

/**
 * Says in words why two pieces are close, naming at most the two best matches. The order comes
 * from how close each one is, compared with what would count as "close" for it.
 */
export function reasonFor(a: Traits, b: Traits): string {
  const close: [name: string, gap: number][] = [
    ['brightness', Math.abs(a.brightness - b.brightness) / 0.06],
    ['roughness', Math.abs(a.roughness - b.roughness) / 0.05],
    ['share of drums', Math.abs(a.percussive - b.percussive) / 0.06],
  ];
  if (a.tempo && b.tempo) close.push(['tempo', tempoGap(a.tempo, b.tempo) / 0.06]);
  const found = close
    .filter(([, gap]) => gap < 1)
    .sort((x, y) => x[1] - y[1])
    .map(([name]) => name);
  if (a.keyClear && b.keyClear && a.key === b.key) {
    return found[0] ? `Same key, close in ${found[0]}` : 'Same key';
  }
  return found.length
    ? `Close in ${found.slice(0, 2).join(' and ')}`
    : 'Close when everything is counted together';
}
