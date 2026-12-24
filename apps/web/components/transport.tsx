'use client';

import { formatTime } from '@resonance/shared';
import { useEffect, useRef, useSyncExternalStore } from 'react';
import type { Player } from '@/lib/player';

export const usePlayerState = (player: Player | undefined) =>
  useSyncExternalStore(
    player?.subscribe ?? (() => () => {}),
    () => player?.getState() ?? 'idle',
    () => 'idle' as const,
  );

export function PlayButton({ player, title }: { player?: Player; title: string }) {
  const state = usePlayerState(player);
  const active = state === 'playing' || state === 'loading';
  return (
    <button
      type="button"
      disabled={!player}
      onClick={() => player?.toggle()}
      aria-label={active ? `Pause ${title}` : `Play ${title}`}
      className="grid size-12 shrink-0 cursor-pointer place-items-center rounded-full border border-text/70 transition-colors hover:bg-text hover:text-room disabled:opacity-50"
    >
      <svg viewBox="0 0 16 16" className="size-4" fill="currentColor" aria-hidden>
        {active ? <path d="M3 2h3.5v12H3zM9.5 2H13v12H9.5z" /> : <path d="M4 1.5 14 8 4 14.5z" />}
      </svg>
    </button>
  );
}

/** Time, a line to drag along, and marks where sections begin. */
export function Scrubber({ player, cuts }: { player: Player; cuts: number[] }) {
  const range = useRef<HTMLInputElement>(null);
  const clock = useRef<HTMLSpanElement>(null);
  const state = usePlayerState(player);

  useEffect(() => {
    let frame = 0;
    const draw = () => {
      const time = player.time();
      const input = range.current!;
      input.value = String(time);
      input.style.setProperty('--done', `${(time / player.duration) * 100}%`);
      const text = formatTime(time);
      // Changed once a second at most, so screen readers are not flooded.
      if (clock.current!.textContent !== text) {
        clock.current!.textContent = text;
        input.setAttribute('aria-valuetext', `${text} of ${formatTime(player.duration)}`);
      }
    };
    const loop = () => {
      draw();
      frame = requestAnimationFrame(loop);
    };
    draw();
    const stop = player.subscribe(draw);
    if (state === 'playing') loop();
    return () => {
      stop();
      cancelAnimationFrame(frame);
    };
  }, [player, state]);

  return (
    <div className="flex min-w-0 flex-1 items-center gap-3 text-[13px]">
      <span ref={clock} className="w-9 text-right">
        0:00
      </span>
      <div className="relative min-w-0 flex-1">
        {cuts.map((cut) => (
          <span
            key={cut}
            aria-hidden
            className="pointer-events-none absolute top-1/2 h-2 w-px -translate-y-1/2 bg-quiet"
            style={{ left: `calc(6px + (100% - 12px) * ${cut})` }}
          />
        ))}
        <input
          ref={range}
          type="range"
          min={0}
          max={player.duration}
          step={0.01}
          defaultValue={0}
          aria-label="Position in the track"
          onChange={(event) => player.seek(Number(event.target.value))}
          onKeyDown={(event) => {
            const step = { ArrowLeft: -5, ArrowDown: -5, ArrowRight: 5, ArrowUp: 5 }[event.key];
            if (step === undefined) return;
            event.preventDefault();
            player.seek(player.time() + step);
          }}
          className="scrubber"
        />
      </div>
      <span className="w-9 text-quiet">{formatTime(player.duration)}</span>
    </div>
  );
}
