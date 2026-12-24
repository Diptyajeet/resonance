import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { StudioPiece } from '@/components/studio-piece';
import { workOf } from '@/lib/visitor-works';
import { requireUser } from '@/server/auth';
import { getDb } from '@/server/db';
import { siteUrl } from '@/server/env';
import { findOwn, jobOf } from '@/server/sculptures';
import { isNewAccount } from '@/server/uploads';

export const metadata: Metadata = { title: 'Studio' };

export default async function StudioPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser(`/studio/${id}`);
  const db = await getDb();
  const piece = await findOwn(db, id, user.id).catch(() => notFound());
  const { state, stage, progress, facts, error } = await jobOf(db, piece.trackId);
  return (
    <StudioPiece
      id={id}
      title={piece.title}
      owner={user.name}
      work={piece.analysisId ? await workOf(db, piece) : null}
      news={{ state, stage, progress, facts, error: state === 'failed' ? error : null }}
      visibility={piece.visibility}
      removed={piece.removedAt !== null}
      link={`${siteUrl()}/s/${id}`}
      suggested={isNewAccount(user) ? 'unlisted' : 'public'}
    />
  );
}
