'use client';

import dynamic from 'next/dynamic';
import { useSearchParams } from 'next/navigation';
import {
  Component,
  memo,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import { webgpuIsEmulated } from '@/lib/emulated';
import type { Player } from '@/lib/player';
import { useQuality, useQuietMotion } from '@/lib/settings';
import { isQuality, roomForHigh, type Tier } from '@/lib/tiers';
import type { Piece, SceneProps } from './scene';

const Scene = dynamic(() => import('./scene'), { ssr: false });

export class Guard extends Component<{ onFail: (reason: unknown) => void; children: ReactNode }> {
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
  /** Name of a picture in public/stills, or the address of a square one. */
  still: string;
  player?: Player;
  markers?: RefObject<(HTMLElement | null)[]>;
  company?: SceneProps['company'];
  names?: SceneProps['names'];
  /** Called once there is something to look at, live or still. */
  onShown?: () => void;
}

/**
 * The quality to start with, known once the page's text is drawn. Phones and computers without a
 * graphics card start low. Everything else starts at Medium and is measured from there.
 */
export function useFirstTier(): Tier | undefined {
  const [first, setFirst] = useState<Tier>();
  useEffect(() => {
    let current = true;
    const frame = requestAnimationFrame(async () => {
      const phone =
        matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 700;
      const weak = (await webgpuIsEmulated()) || phone;
      if (current) setFirst(weak ? 'low' : 'medium');
    });
    return () => {
      current = false;
      cancelAnimationFrame(frame);
    };
  }, []);
  return first;
}

/**
 * A still picture first. The 3D view loads after the page's text and fades in over it.
 * Remembered, because a change in the page around it must not go through the whole 3D view.
 */
export const Stage = memo(function Stage(props: StageProps) {
  const { pieces, label, still, player, markers, company, names, onShown } = props;
  const query = useSearchParams();
  const saved = useQuality();
  const quiet = useQuietMotion();
  const first = useFirstTier();
  const start = first !== undefined;
  const [measured, setMeasured] = useState<Tier>();
  const [backend, setBackend] = useState<string>();
  const [failed, setFailed] = useState(false);
  const [losses, setLosses] = useState(0);
  const frame = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState(true);

  useEffect(() => {
    const watcher = new IntersectionObserver(([entry]) => setSeen(entry!.isIntersecting));
    watcher.observe(frame.current!);
    return () => watcher.disconnect();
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
        ? (measured ?? first)
        : quality;
  // One loss can be a driver restart. A second one means 3D is not safe here.
  const live = tier !== undefined && !failed && losses < 2;
  const shown = live && backend !== undefined;
  const settled = shown || (start && !!quality && !live);
  useEffect(() => {
    if (settled) onShown?.();
  }, [settled, onShown]);
  const picture = `absolute inset-0 size-full transition-opacity duration-700 motion-reduce:duration-200 ${shown ? 'opacity-0' : ''}`;
  return (
    <div
      ref={frame}
      role="img"
      aria-label={label}
      data-stage={shown ? 'live' : live || !quality || !start ? 'loading' : 'still'}
      data-backend={backend}
      data-tier={tier}
      className="absolute inset-0"
    >
      {still.startsWith('/') ? (
        <SquareStill src={still} className={picture} />
      ) : (
        <picture>
          <source media="(orientation: portrait)" srcSet={`/stills/${still}-portrait.webp`} />
          {/* A plain img: the files are already sized and compressed for this one use. */}
          <img
            src={`/stills/${still}.webp`}
            alt=""
            fetchPriority="high"
            className={`${picture} object-cover`}
          />
        </picture>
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
              company={company}
              names={names}
              forceWebGL={query.get('renderer') === 'webgl'}
              continuous={query.has('measure')}
              paused={!seen}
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
});

/** The square picture of a piece. Its edges fade, so no frame shows in a room of another shape. */
export const SquareStill = ({
  src,
  alt = '',
  className = 'absolute inset-0',
}: {
  src: string;
  alt?: string;
  className?: string;
}) => (
  <div className={`${className} grid place-items-center overflow-hidden`}>
    <img
      src={src}
      alt={alt}
      className="absolute size-[100vmin] max-h-full max-w-full object-contain mask-[radial-gradient(closest-side,black_72%,transparent)]"
    />
  </div>
);
