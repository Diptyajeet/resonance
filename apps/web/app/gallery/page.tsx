import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { Gallery } from '@/components/gallery';
import { WorkGrid } from '@/components/work-grid';
import { getDb } from '@/server/db';
import { floorPlan, middleOf } from '@/server/gallery';
import { findSculpture, listPublic } from '@/server/sculptures';

export const metadata: Metadata = { title: 'Gallery' };

interface Props {
  searchParams: Promise<{ at?: string | string[] }>;
}

export default async function GalleryPage({ searchParams }: Props) {
  const { at } = await searchParams;
  const db = await getDb();
  const [plan, pieces, middle, asked] = await Promise.all([
    floorPlan(db),
    listPublic(db, { most: 24 }),
    middleOf(db),
    // Only public pieces have a place, so nobody can look for the others here.
    typeof at === 'string' ? findSculpture(db, at, null).catch(() => null) : null,
  ]);
  const place = asked?.x != null && asked.y != null ? { x: asked.x, y: asked.y } : null;
  return (
    <Suspense fallback={null}>
      <Gallery
        plan={plan}
        start={place ? { ...place, far: 5.7 } : { ...middle, far: 26 }}
        first={place && asked ? asked.id : null}
      >
        <main className="mx-auto max-w-[1680px] px-5 pb-20 text-[13px] md:px-10">
          <h1 className="mt-14 text-[22px] font-medium md:mt-20">Gallery</h1>
          <p className="mt-1 max-w-[52ch] text-quiet">
            {pieces.length
              ? 'The newest pieces, as pictures. The list has all of them, with a search.'
              : 'Nothing stands here yet.'}{' '}
            <Link
              href={pieces.length ? '/works' : '/create'}
              className="underline underline-offset-4"
            >
              {pieces.length ? 'Open the list' : 'Make the first piece'}
            </Link>
          </p>
          <WorkGrid pieces={pieces} />
        </main>
      </Gallery>
    </Suspense>
  );
}
