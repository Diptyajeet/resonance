/** One reading of the live sound. `at` is on the audio clock, in seconds. */
export interface Reading {
  at: number;
  low: number;
  mid: number;
  high: number;
  hit: number;
}

export const FIELDS = 5;
export const SLOTS = 128;

/** One Int32 that counts every record written, then SLOTS records of FIELDS floats. */
export const ringBytes = () => 4 + SLOTS * FIELDS * 4;

/**
 * Holds the last few hundred milliseconds of readings. The worklet writes from the audio
 * thread and the frame loop reads. Neither ever waits for the other.
 */
export class Ring {
  private count: Int32Array;
  private data: Float32Array;
  private out: Reading = { at: 0, low: 0, mid: 0, high: 0, hit: 0 };

  constructor(readonly memory: ArrayBuffer | SharedArrayBuffer) {
    this.count = new Int32Array(memory, 0, 1);
    this.data = new Float32Array(memory, 4, SLOTS * FIELDS);
  }

  /** Used when shared memory is missing and readings arrive as messages. */
  write(record: ArrayLike<number>): void {
    const count = Atomics.load(this.count, 0);
    this.data.set(record, (count % SLOTS) * FIELDS);
    Atomics.store(this.count, 0, count + 1);
  }

  /** The newest reading that has already been heard at this moment. The result is reused. */
  read(heardAt: number): Reading {
    const written = Atomics.load(this.count, 0);
    // Leave a gap behind the writer, so a record is never read while it is replaced.
    const oldest = Math.max(0, written - SLOTS + 8);
    for (let n = written - 1; n >= oldest; n--) {
      const i = (n % SLOTS) * FIELDS;
      if (this.data[i]! <= heardAt || n === oldest) {
        const { out, data } = this;
        out.at = data[i]!;
        out.low = data[i + 1]!;
        out.mid = data[i + 2]!;
        out.high = data[i + 3]!;
        out.hit = data[i + 4]!;
        return out;
      }
    }
    this.out.low = this.out.mid = this.out.high = this.out.hit = 0;
    return this.out;
  }
}
