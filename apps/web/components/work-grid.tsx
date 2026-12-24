import Link from 'next/link';
import { ViewTransition } from 'react';
import { madeOf } from '@/lib/describe';
import { pathOf, pictureOf } from '@/lib/paths';
import type { Sculpture } from '@/server/sculptures';

/** Pieces as pictures with a label, as on a museum wall. */
export function WorkGrid({ pieces, by = true }: { pieces: Sculpture[]; by?: boolean }) {
  return (
    <ul className="mt-10 grid grid-cols-2 gap-x-4 gap-y-10 md:grid-cols-3 md:gap-x-8 xl:grid-cols-4">
      {pieces.map((piece, i) => (
        <li key={piece.id}>
          <Link href={pathOf(piece)} className="group block">
            <ViewTransition name={`work-${piece.id}`} default="none" share="auto">
              <img
                src={pictureOf(piece)}
                alt=""
                width={640}
                height={640}
                // The first ones are in view at once.
                loading={i < 4 ? 'eager' : 'lazy'}
                fetchPriority={i < 2 ? 'high' : undefined}
                className="aspect-square w-full bg-black"
              />
            </ViewTransition>
            <h2 className="mt-3 truncate font-medium underline-offset-4 group-hover:underline">
              {piece.title}
            </h2>
          </Link>
          <p className="mt-0.5 text-quiet">
            {madeOf(piece.family!, piece.material)}
            {by && (
              <Link
                href={`/u/${piece.ownerId}`}
                className="block truncate underline-offset-4 hover:underline"
              >
                {piece.owner}
              </Link>
            )}
          </p>
        </li>
      ))}
    </ul>
  );
}
