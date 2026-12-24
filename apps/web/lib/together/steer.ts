/** Beyond this, in seconds, it is better to jump. */
const JUMP = 0.08;
/** Just after a start nobody minds a jump, and it saves seconds of catching up. */
const FRESH = 0.025;
/** Closer than this, nobody can hear it. Once correcting, it goes on to the smaller one. */
const START = 0.008;
const STOP = 0.003;
/** At most 3% faster or slower, which is half a semitone and lasts a few seconds. */
const MOST = 0.03;
/** A difference is made up in about this many seconds. */
const PACE = 0.8;

export interface Steer {
  jump: boolean;
  /** 1 is the normal speed. */
  rate: number;
}

/** What to do when the sound is `ahead` of the room by so many seconds. Negative is behind. */
export function steer(ahead: number, rate: number, fresh = false): Steer {
  const off = Math.abs(ahead);
  if (off > (fresh ? FRESH : JUMP)) return { jump: true, rate: 1 };
  if (off < (rate === 1 ? START : STOP)) return { jump: false, rate: 1 };
  return { jump: false, rate: 1 - Math.max(-MOST, Math.min(MOST, ahead / PACE)) };
}
