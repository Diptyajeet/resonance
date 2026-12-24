import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { CollectionSettings } from '@/components/collection-settings';
import { SiteHeader } from '@/components/site-header';
import { WorkGrid } from '@/components/work-grid';
import { currentUser } from '@/server/auth';
import { getDb } from '@/server/db';
import { findCollection, itemsOf } from '@/server/social';

interface Props {
  params: Promise<{ id: string }>;
}

const find = cache(async (id: string) => {
  const viewer = await currentUser();
  const shelf = await findCollection(await getDb(), id, viewer).catch(() => notFound());
  return { shelf, mine: shelf.ownerId === viewer?.id };
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { shelf } = await find((await params).id);
  return { title: shelf.title, ...(!shelf.open && { robots: { index: false } }) };
}

export default async function CollectionPage({ params }: Props) {
  const { shelf, mine } = await find((await params).id);
  const pieces = await itemsOf(await getDb(), shelf.id);
  return (
    <>
      <SiteHeader />
      <main className="mx-auto max-w-[1680px] px-5 pb-20 text-[13px] md:px-10">
        <h1 className="mt-14 text-[22px] font-medium break-words md:mt-20">{shelf.title}</h1>
        <p className="mt-1 text-quiet">
          Collected by{' '}
          <Link href={`/u/${shelf.ownerId}`} className="underline underline-offset-4">
            {shelf.owner}
          </Link>
          {!shelf.open && '. Only you can see it.'}
        </p>
        {pieces.length > 0 ? (
          <WorkGrid pieces={pieces} />
        ) : (
          <p className="mt-12 text-quiet">There is nothing in it now.</p>
        )}
        {mine && <CollectionSettings id={shelf.id} title={shelf.title} open={shelf.open} />}
      </main>
    </>
  );
}
