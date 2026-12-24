'use client';

import dynamic from 'next/dynamic';
import { useSearchParams } from 'next/navigation';
import { Component, useCallback, useEffect, useState, type ReactNode } from 'react';
import { TIERS, type Tier } from '@/lib/tiers';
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
  /** Name of the picture in public/stills. */
  still: string;
}

/** A still picture first. The 3D view loads after the page's text and fades in over it. */
export function Stage({ pieces, label, still }: StageProps) {
  const query = useSearchParams();
  const [start, setStart] = useState(false);
  const [backend, setBackend] = useState<string>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setStart(true));
    return () => cancelAnimationFrame(frame);
  }, []);
  const onFail = useCallback((reason: unknown) => {
    console.warn('Showing the still picture, because the 3D view could not start.', reason);
    setFailed(true);
  }, []);
  const asked = query.get('tier');
  const tier: Tier = asked && asked in TIERS ? (asked as Tier) : 'medium';
  return (
    <div
      role="img"
      aria-label={label}
      data-stage={failed ? 'still' : backend ? 'live' : 'loading'}
      data-backend={backend}
      className="absolute inset-0"
    >
      <picture>
        <source media="(orientation: portrait)" srcSet={`/stills/${still}-portrait.webp`} />
        {/* A plain img: the files are already sized and compressed for this one use. */}
        <img
          src={`/stills/${still}.webp`}
          alt=""
          fetchPriority="high"
          className="absolute inset-0 size-full object-cover"
        />
      </picture>
      {start && !failed && (
        <div
          className={`absolute inset-0 transition-opacity duration-700 motion-reduce:duration-200 ${backend ? 'opacity-100' : 'opacity-0'}`}
        >
          <Guard onFail={onFail}>
            <Scene
              pieces={pieces}
              tier={tier}
              forceWebGL={query.get('renderer') === 'webgl'}
              continuous={query.has('measure')}
              onReady={setBackend}
              onFail={onFail}
            />
          </Guard>
        </div>
      )}
    </div>
  );
}
