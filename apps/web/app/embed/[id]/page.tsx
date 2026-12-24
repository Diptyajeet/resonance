import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { cache, Suspense } from 'react';
import { EmbedView } from '@/components/embed-view';
import { pathOf, pictureOf } from '@/lib/paths';
import { workOf } from '@/lib/visitor-works';
import { getDb } from '@/server/db';
import { siteUrl } from '@/server/env';
import { findSculpture } from '@/server/sculptures';

interface Props {
  params: Promise<{ id: string }>;
}

/** Always seen as a stranger sees it, whoever is signed in. */
const find = cache(async (id: string) =>
  findSculpture(await getDb(), id, null).catch(() => notFound()),
);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: (await find((await params).id)).title, robots: { index: false } };
}

export default async function Embed({ params }: Props) {
  const piece = await find((await params).id);
  return (
    <Suspense fallback={null}>
      <EmbedView
        work={{ ...(await workOf(await getDb(), piece)), still: pictureOf(piece) }}
        by={piece.owner}
        link={siteUrl() + pathOf(piece)}
      />
    </Suspense>
  );
}
