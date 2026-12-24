'use client';

import { useEffect, useRef, useState } from 'react';
import { messageOf } from '@/lib/api';
import type { Work } from '@/lib/works';
import { usePlayer } from './player-context';
import { Button, Problem } from './ui';

/** File names that every system accepts. */
const fileName = (title: string, ending: string) =>
  `${
    title
      .normalize('NFKD')
      .replace(/[^\p{L}\p{N}]+/gu, '-')
      .replace(/^-+|-+$/g, '')
      .toLowerCase() || 'sculpture'
  }.${ending}`;

function save(blob: Blob, name: string): void {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}

/** Saves the form as a picture, a silent video or a 3D file. All of it is made in the browser. */
export function ExportPiece({ work, maker }: { work: Work; maker: string }) {
  const player = usePlayer();
  const [busy, setBusy] = useState('');
  const [note, setNote] = useState('');
  const [problem, setProblem] = useState('');
  const [film, setFilm] = useState<boolean>();
  const stop = useRef<AbortController>(undefined);

  useEffect(() => {
    // Known only in the browser. The code for it is loaded when it is needed.
    void import('@/lib/export/film').then(({ filmKind }) => setFilm(filmKind() !== undefined));
    return () => stop.current?.abort();
  }, []);

  async function run(what: string, make: (signal: AbortSignal) => Promise<void>) {
    const control = new AbortController();
    stop.current = control;
    setBusy(what);
    setNote('');
    setProblem('');
    try {
      await make(control.signal);
      setNote('Saved to your downloads.');
    } catch (error) {
      if (!control.signal.aborted) {
        console.warn('The export failed.', error);
        setProblem(messageOf(error));
      }
    } finally {
      setBusy('');
    }
  }

  const picture = () =>
    run('Drawing the picture', async () => {
      const { takePicture } = await import('@/lib/export/picture');
      const started = player && player.getState() !== 'idle';
      const moment = started ? player.time() / player.duration : work.moment;
      save(await takePicture(work, moment), fileName(work.title, 'png'));
    });

  const video = () =>
    run('Recording the video', async (signal) => {
      // Two views at once would share the graphics card, and the music would stutter.
      player?.pause();
      const { FILM, shootFilm } = await import('@/lib/export/film');
      const { blob, ending } = await shootFilm(
        work,
        (share) =>
          setBusy(`Recording, ${Math.floor(share * FILM.seconds)} of ${FILM.seconds} seconds`),
        signal,
      );
      save(blob, fileName(work.title, ending));
    });

  const model = () =>
    run('Making the file', async () => {
      const { castModel } = await import('@/lib/export/model');
      save(await castModel(work, work.title, maker), fileName(work.title, 'glb'));
    });

  const choices = [
    ['Picture', 'The moment you are at, 3840 by 2160', picture],
    ...(film ? [['Video', 'One turn in 10 seconds, without sound', video] as const] : []),
    ['3D file', 'GLB, for 3D programs', model],
  ] as const;

  return (
    <section aria-labelledby="export" className="grid content-start justify-items-start gap-3">
      <h2 id="export" className="font-medium">
        Save the form
      </h2>
      <ul className="grid gap-2">
        {choices.map(([name, what, start]) => (
          <li key={name} className="flex items-center gap-4">
            <Button look="quiet" className="w-24" disabled={!!busy} onClick={start}>
              {name}
            </Button>
            <span className="text-quiet">{what}</span>
          </li>
        ))}
      </ul>
      {film === false && <p className="text-quiet">This browser cannot record video.</p>}
      <div className="flex min-h-10 items-center gap-4">
        <p role="status">{busy ? `${busy}…` : note}</p>
        {busy.startsWith('Recording') && (
          <Button look="quiet" onClick={() => stop.current?.abort()}>
            Stop
          </Button>
        )}
      </div>
      <Problem>{problem}</Problem>
    </section>
  );
}
