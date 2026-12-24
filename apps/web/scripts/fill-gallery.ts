// Fills a local database with sculptures that belong to no real track, to measure the gallery.
// Usage: DATA_DIR=<empty folder> pnpm fill:gallery [how many, 1000 without it]
import { fork } from 'node:child_process';
import { cpus } from 'node:os';
import { fileURLToPath } from 'node:url';
import { chooseFamily, generateForm, packDistant, type Family } from '@resonance/form';
import { count } from 'drizzle-orm';
import { seedTracks } from '@/lib/works';
import { getDb } from '@/server/db';
import { tidy } from '@/server/gallery';
import { analysis, look, MATERIALS, sculpture, track, user } from '@/server/schema';
import { dice, variant } from './variant';

const PEOPLE = 40;
const FIRST =
  'Amber Hollow Silver Slow Northern Paper Quiet Copper Distant Salt Winter Glass'.split(' ');
const LAST =
  'Harbour Signal Orchard Engine Lantern River Static Meadow Tide Mirror Attic Comet'.split(' ');
const tracks = seedTracks().map(({ analysis: data }) => data);

interface Made {
  number: number;
  family: Family;
  form: string;
}

if (process.send) {
  // A helper process: grows forms and sends them back. Growing is nearly all of the work.
  process.on('message', (numbers: number[]) => {
    for (const number of numbers) {
      const data = variant(tracks, number);
      const family = chooseFamily(data);
      const form = packDistant(generateForm({ analysis: data, family, seed: data.source.sha256 }));
      process.send!({ number, family, form: Buffer.from(form).toString('base64') } satisfies Made);
    }
    process.disconnect();
  });
} else await fill();

async function fill() {
  const wanted = Number(process.argv[2] ?? 1000);
  if (!process.env.DATA_DIR) throw new Error('Set DATA_DIR, so that your own data stays as it is.');
  const db = await getDb();
  const [have] = await db.select({ pieces: count() }).from(sculpture);
  const numbers = Array.from({ length: Math.max(0, wanted - have!.pieces) }, (_, i) => i);
  if (have!.pieces > tracks.length) throw new Error('This folder has been filled before.');

  await db.insert(user).values(
    Array.from({ length: PEOPLE }, (_, i) => ({
      id: `test-${i}`,
      name: `Test listener ${i + 1}`,
      email: `test-${i}@resonance.invalid`,
    })),
  );
  const helpers = Math.max(1, Math.min(4, cpus().length - 2));
  const made: Made[] = [];
  await Promise.all(
    Array.from({ length: helpers }, (_, h) => {
      const share = numbers.filter((number) => number % helpers === h);
      return new Promise<void>((done, fail) => {
        const child = fork(fileURLToPath(import.meta.url), { execArgv: process.execArgv });
        child.on('message', (piece: Made) => made.push(piece));
        child.on('exit', (code) => (code ? fail(new Error(`Helper stopped: ${code}`)) : done()));
        child.send(share);
      });
    }),
  );
  made.sort((a, b) => a.number - b.number);
  for (let from = 0; from < made.length; from += 25) {
    const batch = made.slice(from, from + 25).map((piece) => {
      const data = variant(tracks, piece.number);
      const roll = dice(piece.number + 5000);
      const id = `test-${String(piece.number).padStart(4, '0')}`;
      const ownerId = `test-${Math.floor(roll() * PEOPLE)}`;
      const title = `${FIRST[Math.floor(roll() * 12)]} ${LAST[Math.floor(roll() * 12)]}`;
      const material = roll() < 0.3 ? MATERIALS[Math.floor(roll() * 4)]! : null;
      return { piece, data, id, ownerId, title, material };
    });
    await db.insert(track).values(
      batch.map(({ id, ownerId }) => ({
        id,
        ownerId,
        fileName: 'none.mp3',
        storageKey: id,
        bytes: 0,
        type: 'audio/mpeg',
        rightsConfirmedAt: new Date(),
      })),
    );
    await db.insert(analysis).values(
      batch.map(({ id, ownerId, data }) => ({
        id,
        ownerId,
        sha256: data.source.sha256,
        version: data.analysisVersion,
        data,
      })),
    );
    await db.insert(sculpture).values(
      batch.map(({ id, ownerId, title, material, data, piece }) => ({
        id,
        ownerId,
        trackId: id,
        analysisId: id,
        title,
        family: piece.family,
        material,
        fingerprint: data.fingerprint,
        visibility: 'public' as const,
      })),
    );
    await db.insert(look).values(
      batch.map(({ id, piece }) => ({
        sculptureId: id,
        family: piece.family,
        form: Buffer.from(piece.form, 'base64'),
      })),
    );
  }
  // As if everything arrived on opening day. Otherwise 24 seed works would hold the middle.
  await db.update(sculpture).set({ x: null, y: null, homeX: null, homeY: null });
  const { pieces } = await tidy(db);
  console.log(`${pieces} sculptures stand in the gallery.`);
  process.exit(0);
}
