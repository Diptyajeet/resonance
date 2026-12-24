import { FAMILIES } from '@resonance/form';
import { PRODUCT_NAME } from '@resonance/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { Stage } from '@/components/stage';
import { FAMILY_NAMES } from '@/lib/describe';
import { findWork } from '@/lib/works';

export const metadata: Metadata = { title: 'The four families' };

const TIME = {
  ribbon: 'Time runs along it',
  bloom: 'Time spreads from its heart',
  monolith: 'Time climbs it',
  swarm: 'Time flies through it',
};

export default function Families() {
  // One track in all four families, so every difference comes from the family.
  const { slug, title, moment, duration } = findWork('undertow')!;
  return (
    <main className="relative h-dvh min-h-[560px] overflow-hidden text-[13px]">
      <Suspense fallback={null}>
        <Stage
          still="families"
          pieces={FAMILIES.map((family) => ({ slug, family, moment, duration }))}
          label={`${title} four times: as a glass ribbon, a lacquered flower, a standing stone and a school of metal blades.`}
        />
      </Suspense>
      <header className="absolute inset-x-5 top-5 flex justify-between md:inset-x-10 md:top-8">
        <Link href="/" className="py-1 font-medium">
          {PRODUCT_NAME}
        </Link>
        <Link href="/works" className="py-1 text-quiet underline-offset-4 hover:underline">
          All works
        </Link>
      </header>
      <section className="absolute inset-x-5 bottom-5 md:inset-x-10 md:bottom-8">
        <h1 className="text-center text-quiet">{title}, in each of the four families</h1>
        <ul className="mt-4 grid grid-cols-4 gap-2 text-center">
          {FAMILIES.map((family) => (
            <li key={family}>
              <h2 className="font-medium">{FAMILY_NAMES[family]}</h2>
              <p className="mt-0.5 text-quiet">{TIME[family]}</p>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
