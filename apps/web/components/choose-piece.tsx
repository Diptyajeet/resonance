'use client';

import { useEffect, useRef, useState } from 'react';
import { messageOf, send } from '@/lib/api';
import type { RoomConnection } from '@/lib/together/connection';
import { Button, Field, inputClass, Problem } from './ui';

interface Choice {
  id: string;
  title: string;
  owner: string;
  made: string;
  picture: string;
}

/** Lets the host put another piece into the room. */
export function ChoosePiece({ connection, label }: { connection: RoomConnection; label: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [found, setFound] = useState<Choice[]>();
  const [problem, setProblem] = useState('');

  useEffect(() => {
    if (!open) return;
    let current = true;
    const timer = setTimeout(
      () => {
        send<Choice[]>('GET', `/api/sculptures?q=${encodeURIComponent(text)}`).then(
          (pieces) => {
            if (!current) return;
            setFound(pieces);
            setProblem('');
          },
          (error: unknown) => current && setProblem(messageOf(error)),
        );
      },
      text ? 250 : 0,
    );
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [open, text]);

  async function choose(piece: string) {
    setProblem('');
    try {
      const path = `/api/rooms/${connection.id}/pieces`;
      const { ticket } = await send<{ ticket: string }>('POST', path, { piece });
      if (!connection.say({ t: 'piece', ticket })) {
        throw new Error('The room cannot be reached right now. Try again in a moment.');
      }
      dialog.current?.close();
    } catch (error) {
      setProblem(messageOf(error));
    }
  }

  return (
    <>
      <Button
        look="quiet"
        onClick={() => {
          setOpen(true);
          dialog.current?.showModal();
        }}
      >
        {label}
      </Button>
      <dialog
        ref={dialog}
        aria-labelledby="choose"
        onClose={() => setOpen(false)}
        className="m-auto w-[min(520px,calc(100vw-40px))] rounded-sm border border-line bg-room p-6 text-[13px] text-text backdrop:bg-black/70"
      >
        <h2 id="choose" className="text-[17px] font-medium">
          Choose a piece for the room
        </h2>
        <p className="mt-1 text-quiet">Public pieces, and your own that are shared by link.</p>
        <div className="mt-4 grid gap-4">
          <Field label="Search">
            <input
              type="search"
              value={text}
              maxLength={80}
              onChange={(event) => setText(event.target.value)}
              className={inputClass}
            />
          </Field>
          <Problem>{problem}</Problem>
          <ul className="grid h-[42dvh] content-start gap-1 overflow-y-auto" aria-label="Pieces">
            {found?.map((piece) => (
              <li key={piece.id}>
                <button
                  type="button"
                  onClick={() => choose(piece.id)}
                  className="group grid w-full cursor-pointer grid-cols-[56px_1fr] items-center gap-4 text-left"
                >
                  <img
                    src={piece.picture}
                    alt=""
                    width={56}
                    height={56}
                    loading="lazy"
                    className="size-14 bg-black object-cover"
                  />
                  <span className="min-w-0">
                    <span className="block truncate font-medium underline-offset-4 group-hover:underline">
                      {piece.title}
                    </span>
                    <span className="block truncate text-quiet">
                      {piece.made}, {piece.owner}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <p role="status" className="text-quiet empty:hidden">
            {found?.length === 0 && 'Nothing has that name.'}
          </p>
          <Button
            look="quiet"
            className="justify-self-start"
            onClick={() => dialog.current?.close()}
          >
            Close
          </Button>
        </div>
      </dialog>
    </>
  );
}
