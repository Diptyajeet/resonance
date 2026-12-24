import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PiecePage } from '@/components/piece-page';
import { allWorks, findWork } from '@/lib/works';
import { currentUser } from '@/server/auth';
import { getDb } from '@/server/db';
import { findSculpture } from '@/server/sculptures';

interface Props {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: findWork((await params).slug)?.title };
}

export default async function WorkPage({ params }: Props) {
  const { slug } = await params;
  const works = allWorks();
  const at = works.findIndex((work) => work.slug === slug);
  if (at < 0) notFound();
  const { slug: nextSlug, title } = works[(at + 1) % works.length]!;
  const db = await getDb();
  return (
    <PiecePage
      db={db}
      piece={await findSculpture(db, slug, null)}
      viewer={await currentUser()}
      next={{ slug: nextSlug, title }}
    />
  );
}
