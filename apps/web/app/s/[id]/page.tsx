import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { PiecePage } from '@/components/piece-page';
import { currentUser, isAdmin } from '@/server/auth';
import { getDb } from '@/server/db';
import { findSculpture } from '@/server/sculptures';

interface Props {
  params: Promise<{ id: string }>;
}

const find = cache(async (id: string) => {
  const viewer = await currentUser();
  const db = await getDb();
  const piece = await findSculpture(db, id, viewer, isAdmin(viewer)).catch(() => notFound());
  if (!piece.analysisId) notFound();
  return { db, piece, viewer };
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { piece } = await find((await params).id);
  // Unlisted means that search engines should not list it either.
  return { title: piece.title, ...(piece.visibility !== 'public' && { robots: { index: false } }) };
}

export default async function Page({ params }: Props) {
  return <PiecePage {...await find((await params).id)} />;
}
