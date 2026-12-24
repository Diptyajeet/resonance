import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { ListeningRoom } from '@/components/listening-room';
import { workOf } from '@/lib/visitor-works';
import { currentUser } from '@/server/auth';
import { getDb } from '@/server/db';
import { roomService } from '@/server/env';
import { HOUSE } from '@/server/house';
import { findRoom, pieceOf } from '@/server/rooms';
import { findSculpture } from '@/server/sculptures';

interface Props {
  params: Promise<{ id: string }>;
}

const find = cache(async (id: string) => {
  if (!roomService()) notFound();
  return findRoom(await getDb(), id).catch(() => notFound());
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { owner } = await find((await params).id);
  // Whoever has the link may come in, so search engines should not have it.
  return { title: `${owner}'s listening room`, robots: { index: false } };
}

export default async function RoomPage({ params }: Props) {
  const { id, owner } = await find((await params).id);
  const db = await getDb();
  const [viewer, chosen] = await Promise.all([currentUser(), pieceOf(db, id)]);
  const piece = chosen ? await findSculpture(db, chosen, null).catch(() => null) : null;
  const first = piece && {
    ...(await workOf(db, piece)),
    by: piece.ownerId === HOUSE ? null : piece.owner,
  };
  return <ListeningRoom id={id} owner={owner} first={first} name={viewer?.name ?? null} />;
}
