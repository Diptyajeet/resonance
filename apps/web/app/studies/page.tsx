import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { PRODUCT_NAME } from '@resonance/shared';
import { Stage } from '@/components/stage';
import { peakMoment, SEEDS, type SeedSlug } from '@/lib/seeds';

export const metadata: Metadata = { title: 'Three studies' };

const pieces = Object.entries(SEEDS).map(([slug, { title, analysis }]) => ({
  slug: slug as SeedSlug,
  title,
  analysis,
  moment: peakMoment(analysis),
}));

export default function Studies() {
  return (
    <main className="relative h-dvh min-h-[560px] overflow-hidden">
      <Suspense fallback={null}>
        <Stage
          still="studies"
          pieces={pieces.map(({ slug, moment }) => ({ slug, moment }))}
          label="Three glass ribbons side by side, one for each track."
        />
      </Suspense>
      <header className="absolute inset-x-6 top-6 flex justify-between text-[13px] md:inset-x-10 md:top-9">
        <Link href="/" className="font-medium">
          {PRODUCT_NAME}
        </Link>
        <h1 className="text-quiet">Three studies</h1>
      </header>
      <ul className="absolute inset-x-0 bottom-6 grid grid-cols-3 text-center text-[13px] md:bottom-10">
        {pieces.map(({ slug, title, analysis }) => (
          <li key={slug}>
            <h2 className="font-medium">{title}</h2>
            <p className="mt-1 text-quiet">
              {analysis.rhythm.tempo} BPM
              <br />
              {analysis.harmony.key.label}
            </p>
          </li>
        ))}
      </ul>
    </main>
  );
}
