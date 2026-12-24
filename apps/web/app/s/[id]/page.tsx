import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { ReportButton } from '@/components/report-button';
import { SculptureView } from '@/components/sculpture-view';
import { workOf } from '@/lib/visitor-works';
import { currentUser, isAdmin } from '@/server/auth';
import { getDb } from '@/server/db';
import { findSculpture } from '@/server/sculptures';

interface Props {
  params: Promise<{ id: string }>;
}

const find = cache(async (id: string) => {
  const user = await currentUser();
  const piece = await findSculpture(await getDb(), id, user, isAdmin(user)).catch(() => notFound());
  if (!piece.analysisId) notFound();
  return { piece, mine: piece.ownerId === user?.id };
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { piece } = await find((await params).id);
  // Unlisted means that search engines should not list it either.
  return { title: piece.title, ...(piece.visibility !== 'public' && { robots: { index: false } }) };
}

export default async function Piece({ params }: Props) {
  const { id } = await params;
  const { piece, mine } = await find(id);
  return (
    <SculptureView
      work={await workOf(await getDb(), piece)}
      by={piece.owner}
      countAt={mine ? undefined : `/api/sculptures/${id}/plays`}
    >
      <aside
        aria-label="About this piece"
        className="flex justify-end px-5 py-6 text-[13px] md:px-10"
      >
        {mine ? (
          <Link href={`/studio/${id}`} className="underline underline-offset-4">
            Change it in your studio
          </Link>
        ) : (
          <ReportButton id={id} />
        )}
      </aside>
    </SculptureView>
  );
}
