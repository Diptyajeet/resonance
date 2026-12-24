'use client';

import { PRODUCT_NAME } from '@resonance/shared';
import { useEffect, useMemo, useState } from 'react';
import { describe, madeOf } from '@/lib/describe';
import { Player } from '@/lib/player';
import type { Work } from '@/lib/works';
import { SquareStill, Stage } from './stage';
import { PlayButton, Scrubber, usePlayerState } from './transport';

/** A sculpture on someone else's page. Nothing but a picture is loaded until it is played. */
export function EmbedView({ work, by, link }: { work: Work; by: string; link: string }) {
  const { title, family, material, analysis, audio, moment, duration } = work;
  const [player, setPlayer] = useState<Player>();
  const state = usePlayerState(player);
  const started = state !== 'idle';
  useEffect(() => {
    const created = new Player(audio, duration, 'none');
    setPlayer(created);
    return () => {
      created.dispose();
      setPlayer(undefined);
    };
  }, [audio, duration]);
  const pieces = useMemo(
    () => [{ analysis, family, material, moment, duration }],
    [analysis, family, material, moment, duration],
  );
  const label = describe(title, family, material);
  return (
    <main className="relative h-dvh min-h-[240px] overflow-hidden bg-black text-[13px]">
      {started ? (
        <Stage still={work.still} pieces={pieces} label={label} player={player} />
      ) : (
        <SquareStill src={work.still} alt={label} />
      )}
      <div className="pointer-events-none absolute inset-x-4 bottom-4 grid gap-3 *:pointer-events-auto">
        <div className="flex items-end justify-between gap-4">
          <div className="min-w-0">
            <h1 className="truncate text-[17px] leading-tight font-medium">{title}</h1>
            <p className="mt-0.5 truncate text-quiet">
              {madeOf(family, material)}, by {by}
            </p>
          </div>
          <a
            href={link}
            target="_blank"
            rel="noopener"
            className="shrink-0 py-1 text-quiet underline underline-offset-4"
          >
            {PRODUCT_NAME}
            <span className="sr-only"> (opens a new tab)</span>
          </a>
        </div>
        <div className="flex min-h-12 items-center gap-4">
          <PlayButton player={player} title={title} />
          {started && player && <Scrubber player={player} cuts={work.cuts} />}
        </div>
        <p role="status" className="empty:hidden">
          {state === 'error' && 'This track could not be played. Press play to try again.'}
        </p>
      </div>
    </main>
  );
}
