// Listens to the playing track and reports how loud its low, middle and high parts are.
// Records go through shared memory when the page has it, and as messages when it does not.
// The record layout is described in lib/ring.ts.

const FIELDS = 5;
const EVERY = 2; // blocks of 128 samples, about 6 ms

class Meter extends AudioWorkletProcessor {
  constructor({ processorOptions }) {
    super();
    const { memory, slots } = processorOptions;
    if (memory) {
      this.count = new Int32Array(memory, 0, 1);
      this.data = new Float32Array(memory, 4, slots * FIELDS);
      this.slots = slots;
    }
    this.lowPass = 0;
    this.midPass = 0;
    this.sums = [0, 0, 0];
    this.blocks = 0;
    this.average = 0;
    this.lowCut = 1 - Math.exp((-2 * Math.PI * 160) / sampleRate);
    this.midCut = 1 - Math.exp((-2 * Math.PI * 2200) / sampleRate);
    this.running = true;
    this.port.onmessage = () => (this.running = false);
  }

  process([input]) {
    const left = input[0];
    const right = input[1] ?? left;
    if (left) {
      for (let i = 0; i < left.length; i++) {
        const x = (left[i] + right[i]) / 2;
        this.lowPass += this.lowCut * (x - this.lowPass);
        this.midPass += this.midCut * (x - this.midPass);
        const middle = this.midPass - this.lowPass;
        const high = x - this.midPass;
        this.sums[0] += this.lowPass * this.lowPass;
        this.sums[1] += middle * middle;
        this.sums[2] += high * high;
      }
    }
    if (++this.blocks === EVERY) {
      const [low, mid, high] = this.sums.map((sum) => Math.sqrt(sum / (EVERY * 128)));
      const total = low + mid + high;
      // A hit is sound well above the level of the last tenth of a second.
      const hit = Math.max(0, total - this.average * 1.25);
      this.average += (total - this.average) * 0.06;
      this.send(currentTime, low, mid, high, hit);
      this.sums = [0, 0, 0];
      this.blocks = 0;
    }
    return this.running;
  }

  send(...record) {
    if (!this.data) {
      this.port.postMessage(record);
      return;
    }
    const count = Atomics.load(this.count, 0);
    this.data.set(record, (count % this.slots) * FIELDS);
    Atomics.store(this.count, 0, count + 1);
  }
}

registerProcessor('meter', Meter);
