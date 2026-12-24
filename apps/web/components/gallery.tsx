'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { madeOf } from '@/lib/describe';
import type { Stand } from '@/lib/gallery/tile-mesh';
import type { FloorPlan } from '@/lib/gallery/world';
import { pathOf } from '@/lib/paths';
import { useQuality, useQuietMotion } from '@/lib/settings';
import { isQuality, type Tier } from '@/lib/tiers';
import type { TilePiece } from '@/lib/tiles';
import type { GalleryControls } from './gallery-scene';
import { QualityMenu } from './quality-menu';
import { SiteHeader } from './site-header';
import { firstTier, Guard } from './stage';
import { Button } from './ui';

const Scene = dynamic(() => import('./gallery-scene'), { ssr: false });
const LABELS = 8;

interface Props {
  plan: FloorPlan;
  start: { x: number; y: number; far: number };
  first: string | null;
  /** The same pieces as pictures, for browsers and visitors without 3D. */
  children: ReactNode;
}

export function Gallery({ plan, start, first, children }: Props) {
  const query = useSearchParams();
  const saved = useQuality();
  const quiet = useQuietMotion();
  const surface = useRef<HTMLDivElement>(null);
  const labels = useRef<(HTMLElement | null)[]>([]);
  const controls = useRef<GalleryControls>(null);
  const [begun, setBegun] = useState(false);
  const [measured, setMeasured] = useState<Tier>();
  const [backend, setBackend] = useState<string>();
  const [losses, setLosses] = useState(0);
  const [failed, setFailed] = useState(false);
  const [focus, setFocus] = useState<TilePiece | null>(null);
  const [trouble, setTrouble] = useState(false);
  const [veiled, setVeiled] = useState(false);
  const pieces = plan.reduce((sum, [, , count]) => sum + count, 0);

  useEffect(() => {
    const frame = requestAnimationFrame(() => setBegun(true));
    return () => cancelAnimationFrame(frame);
  }, []);
  const onFocus = useCallback((stand: Stand | null) => setFocus(stand?.piece ?? null), []);
  const onLost = useCallback(() => {
    setBackend(undefined);
    setLosses((count) => count + 1);
  }, []);
  const onFail = useCallback((reason: unknown) => {
    console.warn('Showing the list, because the 3D view could not start.', reason);
    setFailed(true);
  }, []);
  const fading = useRef<ReturnType<typeof setTimeout>>(undefined);
  const behindFade = useCallback((change: () => void) => {
    setVeiled(true);
    clearTimeout(fading.current);
    fading.current = setTimeout(() => {
      change();
      setVeiled(false);
    }, 200);
  }, []);
  useEffect(() => () => clearTimeout(fading.current), []);

  const asked = query.get('tier');
  const quality = isQuality(asked) ? asked : saved;
  const automatic = quality === 'auto';
  const settled = begun && quality !== undefined;
  const still = settled && (quality === 'still' || failed || losses >= 2 || pieces === 0);
  const tier: Tier | undefined =
    !settled || still ? undefined : automatic ? (measured ?? firstTier()) : (quality as Tier);
  const shown = tier !== undefined && backend !== undefined;

  if (still) {
    return (
      <>
        <SiteHeader>
          <QualityMenu />
        </SiteHeader>
        {children}
      </>
    );
  }
  return (
    <main
      data-stage={shown ? 'live' : 'loading'}
      data-backend={backend}
      data-tier={tier}
      className="relative h-dvh min-h-[480px] overflow-hidden text-[13px]"
    >
      <div
        ref={surface}
        role="application"
        tabIndex={0}
        aria-label="The gallery floor"
        aria-describedby="how"
        className="absolute inset-0 cursor-grab touch-none outline-offset-[-6px]"
      >
        {tier && (
          <div
            className={`absolute inset-0 transition-opacity duration-700 motion-reduce:duration-200 ${shown && !veiled ? 'opacity-100' : 'opacity-0'}`}
          >
            <Guard onFail={onFail}>
              <Scene
                key={losses}
                plan={plan}
                start={start}
                first={first}
                tier={tier}
                quiet={quiet}
                forceWebGL={query.get('renderer') === 'webgl'}
                continuous={query.has('measure')}
                surface={surface}
                labels={labels}
                controls={controls}
                behindFade={behindFade}
                onFocus={onFocus}
                onTrouble={setTrouble}
                onReady={setBackend}
                onSlow={automatic ? setMeasured : undefined}
                onLost={onLost}
              />
            </Guard>
          </div>
        )}
        <div aria-hidden className={veiled ? 'invisible' : undefined}>
          {Array.from({ length: LABELS }, (_, i) => (
            <span
              key={i}
              ref={(element) => {
                labels.current[i] = element;
              }}
              className="pointer-events-none absolute top-0 left-0 max-w-40 truncate opacity-0"
            />
          ))}
        </div>
      </div>

      {/* Pieces pass behind the text. The shade keeps it readable over any of them. */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-[linear-gradient(#030304d9,transparent_7rem),radial-gradient(34rem_24rem_at_0_100%,#030304f2_35%,transparent),radial-gradient(26rem_11rem_at_100%_100%,#030304e6_35%,transparent)] max-md:bg-[linear-gradient(#030304d9,transparent_7rem),linear-gradient(transparent_calc(100%-21rem),#030304f2_calc(100%-12rem))]"
      />
      <SiteHeader over />

      <section className="pointer-events-none absolute inset-x-5 bottom-5 flex items-end justify-between gap-6 md:inset-x-10 md:bottom-8 *:pointer-events-auto">
        <div className="max-w-[340px]" aria-live="polite">
          {focus ? (
            <FocusLabel
              key={focus.id}
              piece={focus}
              onVisit={(id, at) => controls.current?.visit(id, at)}
              onLeave={() => {
                controls.current?.stepBack();
                surface.current?.focus();
              }}
            />
          ) : (
            <>
              <h1 className="text-[22px] leading-tight font-medium">Gallery</h1>
              <p className="mt-1 text-quiet">
                {pieces === 1 ? 'One sculpture.' : `${pieces.toLocaleString('en')} sculptures.`}{' '}
                Music that sounds alike stands close together.
              </p>
              <p id="how" className="mt-3 text-quiet">
                <span className="pointer-coarse:hidden">
                  Drag to move, scroll to come closer, click a piece to visit it. Arrow keys, + and
                  Enter work too.
                </span>
                <span className="hidden pointer-coarse:inline">
                  Drag to move, pinch to come closer, tap a piece to visit it.
                </span>
              </p>
            </>
          )}
          {!shown && (
            <p role="status" className="mt-3">
              Opening the gallery
            </p>
          )}
          {trouble && (
            <div role="alert" className="mt-3 grid justify-items-start gap-2">
              <p>Part of the gallery could not be loaded.</p>
              <Button look="quiet" onClick={() => controls.current?.retry()}>
                Try again
              </Button>
            </div>
          )}
        </div>
        <div className="flex flex-col items-end gap-3 md:flex-row md:items-center md:gap-6">
          <div className="hidden md:block">
            <QualityMenu />
          </div>
          <Link
            href="/works"
            className="flex h-8 items-center rounded-sm border border-line px-3 whitespace-nowrap hover:border-quiet"
          >
            See as a list
          </Link>
        </div>
      </section>
    </main>
  );
}

interface Neighbour {
  id: string;
  title: string;
  x: number | null;
  y: number | null;
  reason: string;
}

function FocusLabel({
  piece,
  onVisit,
  onLeave,
}: {
  piece: TilePiece;
  onVisit: (id: string, at: { x: number; y: number }) => void;
  onLeave: () => void;
}) {
  const [similar, setSimilar] = useState<Neighbour[]>([]);
  useEffect(() => {
    const stop = new AbortController();
    fetch(`/api/sculptures/${piece.id}/similar`, { signal: stop.signal })
      .then((answer) => (answer.ok ? (answer.json() as Promise<Neighbour[]>) : []))
      .then(setSimilar)
      // An extra. The piece itself can be opened without it.
      .catch(() => {});
    return () => stop.abort();
  }, [piece.id]);
  return (
    <>
      <h1 className="text-[22px] leading-tight font-medium">{piece.title}</h1>
      <p className="mt-1 text-quiet">
        {madeOf(piece.family, piece.material)}
        <span className="block">By {piece.owner}</span>
      </p>
      <div className="mt-4 flex gap-3">
        <Link
          href={pathOf(piece)}
          className="inline-flex h-10 items-center rounded-sm bg-text px-4 font-medium text-room hover:bg-white"
        >
          Open and listen
        </Link>
        <Button look="quiet" onClick={onLeave}>
          Step back
        </Button>
      </div>
      {similar.length > 0 && (
        <div className="mt-5 hidden sm:block">
          <h2 className="font-medium">Sounds alike</h2>
          <ul className="mt-1.5 grid gap-1.5">
            {similar.map(({ id, title, x, y, reason }) => (
              <li key={id}>
                <button
                  type="button"
                  disabled={x === null || y === null}
                  onClick={() => onVisit(id, { x: x!, y: y! })}
                  className="group cursor-pointer text-left"
                >
                  <span className="underline-offset-4 group-hover:underline">{title}</span>{' '}
                  <span className="text-quiet">{reason}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}
