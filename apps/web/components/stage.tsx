'use client';

import dynamic from 'next/dynamic';
import { useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { TIERS, type Tier } from '@/lib/tiers';
import type { Piece } from './scene';

const Scene = dynamic(() => import('./scene'), { ssr: false });

/** Holds the 3D view. It loads after the page's text, and fades in over the still image. */
export function Stage({ pieces, label }: { pieces: Piece[]; label: string }) {
  const query = useSearchParams();
  const [start, setStart] = useState(false);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setStart(true));
    return () => cancelAnimationFrame(frame);
  }, []);
  const asked = query.get('tier');
  const tier: Tier = asked && asked in TIERS ? (asked as Tier) : 'medium';
  return (
    <div
      role="img"
      aria-label={label}
      data-ready={ready}
      className="absolute inset-0 opacity-0 transition-opacity duration-700 data-[ready=true]:opacity-100 motion-reduce:duration-200"
    >
      {start && (
        <Scene
          pieces={pieces}
          tier={tier}
          forceWebGL={query.get('renderer') === 'webgl'}
          onReady={() => setReady(true)}
        />
      )}
    </div>
  );
}
