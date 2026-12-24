interface Sample {
  offset: number;
  trip: number;
  at: number;
}

/** Old answers are forgotten, because computer clocks drift apart. */
const REMEMBERED = 60_000;
const BEST = 5;

/** Knows what time it is in the room. All times are in milliseconds. */
export class RoomClock {
  private samples: Sample[] = [];

  constructor(private local: () => number = () => performance.now()) {}

  /** One question and its answer: when it left, and what the room's clock said. */
  add(sent: number, roomTime: number): void {
    const at = this.local();
    // The answer is as old as the way back, which is taken to be half of the whole trip.
    this.samples.push({ offset: roomTime - (sent + at) / 2, trip: at - sent, at });
    this.samples = this.samples.filter((sample) => sample.at > at - REMEMBERED);
  }

  /** After a lost connection the computer may have slept, so nothing known before counts. */
  forget(): void {
    this.samples = [];
  }

  get ready(): boolean {
    return this.samples.length >= 3;
  }

  /** The middle one of the fastest answers. A slow one was held up somewhere, and says little. */
  private get offset(): number {
    const best = [...this.samples]
      .sort((a, b) => a.trip - b.trip)
      .slice(0, BEST)
      .map((sample) => sample.offset)
      .sort((a, b) => a - b);
    return best[Math.floor(best.length / 2)] ?? 0;
  }

  now(): number {
    return this.local() + this.offset;
  }
}
