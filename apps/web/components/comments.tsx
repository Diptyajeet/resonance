'use client';

import { formatTime } from '@resonance/shared';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import { messageOf, send } from '@/lib/api';
import type { Note } from '@/lib/notes';
import { usePlayer } from './player-context';
import { ReportButton } from './report-button';
import { Button, inputClass, Problem } from './ui';
import { useVisitor } from './visitor';

interface Props {
  id: string;
  ownerId: string;
  notes: Note[];
}

/** What people said, in the order of the track. Each one is a way back to its moment. */
export function Comments({ id, ownerId, notes }: Props) {
  const visitor = useVisitor();
  const player = usePlayer();
  const router = useRouter();
  const here = usePathname();
  const [problem, setProblem] = useState('');
  /** Kept from the first letter, so the music can play on while someone writes. */
  const [moment, setMoment] = useState<number | null>(null);
  const [now, setNow] = useState(0);
  const pinned = moment ?? now;

  useEffect(() => {
    if (!player) return;
    const look = () => setNow(Math.floor(player.time()));
    const timer = setInterval(look, 500);
    const stop = player.subscribe(look);
    return () => {
      clearInterval(timer);
      stop();
    };
  }, [player]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setProblem('');
    try {
      const text = new FormData(form).get('text');
      await send('POST', `/api/sculptures/${id}/comments`, { moment: pinned, text });
      form.reset();
      setMoment(null);
      router.refresh();
    } catch (error) {
      setProblem(messageOf(error));
    }
  }

  return (
    <section aria-labelledby="comments">
      <h2 id="comments" className="text-[17px] font-medium">
        Comments
      </h2>
      {visitor ? (
        <form onSubmit={submit} className="mt-4 grid justify-items-start gap-3">
          <label htmlFor="comment" className="text-quiet">
            Pinned to {formatTime(pinned)}
            {moment !== null && (
              <>
                {' '}
                <button
                  type="button"
                  onClick={() => setMoment(null)}
                  className="cursor-pointer underline underline-offset-4"
                >
                  Follow the music
                </button>
              </>
            )}
          </label>
          <textarea
            id="comment"
            name="text"
            rows={2}
            required
            maxLength={500}
            placeholder="What happens here?"
            onInput={() => setMoment((kept) => kept ?? now)}
            className={inputClass}
          />
          <Problem>{problem}</Problem>
          <Button type="submit" look="quiet">
            Comment
          </Button>
        </form>
      ) : (
        <p className="mt-3 text-quiet">
          <Link
            href={`/sign-in?next=${encodeURIComponent(here)}`}
            className="underline underline-offset-4"
          >
            Sign in
          </Link>{' '}
          to say something about a moment in the track.
        </p>
      )}
      {notes.length === 0 ? (
        <p className="mt-6 text-quiet">Nobody has said anything yet.</p>
      ) : (
        <ol className="mt-6 grid gap-5 border-t border-line pt-5">
          {notes.map((note) => (
            <li key={note.id} className="grid grid-cols-[3rem_1fr] gap-x-3">
              <button
                type="button"
                onClick={() => {
                  player?.seek(note.moment);
                  if (player?.getState() === 'idle') void player.play();
                }}
                aria-label={`Go to ${formatTime(note.moment)}`}
                className="cursor-pointer self-start py-0.5 text-left underline underline-offset-4"
              >
                {formatTime(note.moment)}
              </button>
              <div className="min-w-0">
                <Link
                  href={`/u/${note.userId}`}
                  className="font-medium underline-offset-4 hover:underline"
                >
                  {note.name}
                </Link>
                <p className="mt-0.5 break-words whitespace-pre-line">{note.text}</p>
                <div className="mt-1">
                  {visitor && (visitor === note.userId || visitor === ownerId) ? (
                    <button
                      type="button"
                      onClick={() =>
                        send('DELETE', `/api/comments/${note.id}`).then(
                          () => router.refresh(),
                          (error) => setProblem(messageOf(error)),
                        )
                      }
                      className="cursor-pointer py-1 text-quiet underline-offset-4 hover:underline"
                    >
                      Delete
                    </button>
                  ) : (
                    <ReportButton path={`comments/${note.id}`} what="comment" />
                  )}
                </div>
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
