'use client';

import dynamic from 'next/dynamic';
import { useSearchParams } from 'next/navigation';
import { Component, useCallback, useEffect, useState, type ReactNode, type RefObject } from 'react';
import type { Player } from '@/lib/player';
import { useQuality, useQuietMotion } from '@/lib/settings';
import { isQuality, roomForHigh, type Tier } from '@/lib/tiers';
import type { Piece } from './scene';

const Scene = dynamic(() => import('./scene'), { ssr: false });

class Guard extends Component<{ onFail: (reason: unknown) => void; children: ReactNode }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override componentDidCatch(error: unknown) {
    this.props.onFail(error);
  }
  override render() {
    return this.state.failed ? null : this.props.children;
  }
}

interface StageProps {
  pieces: Piece[];
  label: string;
  /** Name of the picture in public/stills, if there is one. */
  still: string | null;
  player?: Player;
  markers?: RefObject<(HTMLElement | null)[]>;
  /** Called once there is something to look at, live or still. */
  onShown?: () => void;
}

/** Phones start low. Everything else starts at Medium and is measured from there. */
const firstTier = (): Tier =>
  matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 700
    ? 'low'
    : 'medium';

/** A still picture first. The 3D view loads after the page's text and fades in over it. */
export function Stage({ pieces, label, still, player, markers, onShown }: StageProps) {
  const query = useSearchParams();
  const saved = useQuality();
  const quiet = useQuietMotion();
  const [start, setStart] = useState(false);
  const [measured, setMeasured] = useState<Tier>();
  const [backend, setBackend] = useState<string>();
  const [failed, setFailed] = useState(false);
  const [losses, setLosses] = useState(0);

  useEffect(() => {
    const frame = requestAnimationFrame(() => setStart(true));
    return () => cancelAnimationFrame(frame);
  }, []);
  const onFail = useCallback((reason: unknown) => {
    console.warn('Showing the still picture, because the 3D view could not start.', reason);
    setFailed(true);
  }, []);
  const onReady = useCallback((name: string, gpuTime: number | null) => {
    setBackend(name);
    setMeasured((tier) => tier ?? (gpuTime !== null && roomForHigh(gpuTime) ? 'high' : tier));
  }, []);
  const onLost = useCallback(() => {
    setBackend(undefined);
    setLosses((count) => count + 1);
  }, []);

  const asked = query.get('tier');
  const quality = isQuality(asked) ? asked : saved;
  const automatic = quality === 'auto';
  const tier: Tier | undefined =
    !start || !quality || quality === 'still'
      ? undefined
      : quality === 'auto'
        ? (measured ?? firstTier())
        : quality;
  // One loss can be a driver restart. A second one means 3D is not safe here.
  const live = tier !== undefined && !failed && losses < 2;
  const shown = live && backend !== undefined;
  const settled = shown || (start && !!quality && !live);
  useEffect(() => {
    if (settled) onShown?.();
  }, [settled, onShown]);
  return (
    <div
      role="img"
      aria-label={label}
      data-stage={shown ? 'live' : live || !quality || !start ? 'loading' : 'still'}
      data-backend={backend}
      data-tier={tier}
      className="absolute inset-0"
    >
      {still && (
        <picture>
          <source media="(orientation: portrait)" srcSet={`/stills/${still}-portrait.webp`} />
          {/* A plain img: the files are already sized and compressed for this one use. */}
          <img
            src={`/stills/${still}.webp`}
            alt=""
            fetchPriority="high"
            className={`absolute inset-0 size-full object-cover transition-opacity duration-700 motion-reduce:duration-200 ${shown ? 'opacity-0' : ''}`}
          />
        </picture>
      )}
      {!still && !live && quality && start && (
        <p className="absolute inset-x-5 top-[38%] text-center text-[13px] text-quiet">
          There is no still picture of this piece yet. The labels describe its form.
        </p>
      )}
      {live && (
        <div
          className={`absolute inset-0 transition-opacity duration-700 motion-reduce:duration-200 ${shown ? 'opacity-100' : 'opacity-0'}`}
        >
          <Guard onFail={onFail}>
            <Scene
              key={losses}
              pieces={pieces}
              tier={tier}
              player={player}
              quiet={quiet}
              markers={markers}
              forceWebGL={query.get('renderer') === 'webgl'}
              continuous={query.has('measure')}
              onReady={onReady}
              onSlow={automatic ? setMeasured : undefined}
              onLost={onLost}
              onFail={onFail}
            />
          </Guard>
        </div>
      )}
    </div>
  );
}
