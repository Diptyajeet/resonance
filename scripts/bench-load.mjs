// Puts many people into listening rooms, and many readers on the gallery. Starts its own app.
// Usage: pnpm build, then node scripts/bench-load.mjs [rooms] [people in each]
import { spawn, spawnSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { signTicket } from '../packages/shared/src/tickets.ts';

const rooms = Number(process.argv[2] ?? 20);
const crowd = Number(process.argv[3] ?? 25);
const SECONDS = 15;
const READERS = 10;
const SITE = 'http://localhost:3100';
const SECRET = 'only-for-this-load-test';
const folder = join(tmpdir(), 'resonance-bench-load');

const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const ok = (address) =>
  fetch(address).then(
    (answer) => answer.ok,
    () => false,
  );
const report = (name, times, seconds) => {
  times.sort((a, b) => a - b);
  const [half, most] = [0.5, 0.95].map((part) => times[Math.floor(times.length * part)].toFixed(1));
  const rate = Math.round(times.length / seconds);
  console.log(`${name}: ${rate} a second, median ${half} ms, p95 ${most} ms`);
};

if (await ok(SITE)) throw new Error('Stop the running app first. This test starts its own.');
rmSync(folder, { recursive: true, force: true });
const app = spawn(process.execPath, ['scripts/dev.mjs', '--built'], {
  cwd: fileURLToPath(new URL('..', import.meta.url)),
  env: { ...process.env, DATA_DIR: folder, ROOMS_SECRET: SECRET },
  stdio: 'ignore',
});

async function come(room, who) {
  const now = Date.now();
  const ticket = await signTicket(SECRET, {
    ...{ k: 'enter', room, who, name: who, maker: false },
    ...{ piece: { id: 'undertow', duration: 60 }, made: now, ends: now + 60_000 },
  });
  const socket = new WebSocket(`ws://127.0.0.1:8012/rooms/${room}`, {
    protocols: ['resonance', ticket],
    headers: { origin: SITE },
  });
  await new Promise((done, fail) => {
    socket.onopen = done;
    socket.onerror = () => fail(new Error(`${who} could not enter ${room}.`));
  });
  return socket;
}

try {
  while (!(await ok(SITE)) || !(await ok('http://127.0.0.1:8012/health'))) await wait(200);

  const trips = [];
  const pulses = new Map();
  const arrivals = [];
  let lost = 0;
  let stopping = false;
  const began = performance.now();
  const everyone = await Promise.all(
    Array.from({ length: rooms * crowd }, async (_, i) => {
      const socket = await come(`load-${i % rooms}`, `p${i}`);
      socket.onmessage = ({ data }) => {
        const message = JSON.parse(data);
        if (message.t === 'pong') trips.push(performance.now() - message.at);
        if (message.t === 'pulse') arrivals.push(performance.now() - pulses.get(message.who));
      };
      socket.onclose = () => (lost += stopping ? 0 : 1);
      return socket;
    }),
  );
  console.log(
    `${everyone.length} people in ${rooms} rooms after ${Math.round(performance.now() - began)} ms`,
  );
  // The rush of arrivals is over after this. It is not what a full room feels like.
  await wait(2000);
  // As the site does it: a ping every 4 seconds. Here everyone also pulses every 3 seconds.
  const timers = [];
  const every = (ms, run) => {
    // Everyone at another moment, as people are.
    timers.push(
      setTimeout(() => {
        run();
        timers.push(setInterval(run, ms));
      }, Math.random() * ms),
    );
  };
  everyone.forEach((socket, i) => {
    const say = (message) => socket.send(JSON.stringify(message));
    every(4000, () => say({ t: 'ping', at: performance.now() }));
    every(3000, () => {
      pulses.set(`p${i}`, performance.now());
      say({ t: 'pulse' });
    });
  });
  await wait(SECONDS * 1000);
  timers.forEach((timer) => clearInterval(timer));
  await wait(500);
  report('answers to pings', trips, SECONDS);
  report('pulses delivered', arrivals, SECONDS);
  console.log(`connections lost: ${lost}`);
  stopping = true;
  everyone.forEach((socket) => socket.close());

  const reads = [];
  const until = performance.now() + SECONDS * 1000;
  await Promise.all(
    Array.from({ length: READERS }, async () => {
      while (performance.now() < until) {
        const start = performance.now();
        const answer = await fetch(`${SITE}/api/gallery/0.0`);
        if (!answer.ok) throw new Error(`The gallery answered ${answer.status}.`);
        await answer.arrayBuffer();
        reads.push(performance.now() - start);
      }
    }),
  );
  report(`gallery reads by ${READERS} at once`, reads, SECONDS);
} finally {
  if (process.platform === 'win32') spawnSync('taskkill', ['/pid', `${app.pid}`, '/T', '/F']);
  else app.kill('SIGINT');
}
