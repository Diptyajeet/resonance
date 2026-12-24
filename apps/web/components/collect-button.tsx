'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useRef, useState, type FormEvent } from 'react';
import { messageOf, send } from '@/lib/api';
import { Button, Field, inputClass, Problem } from './ui';
import { useVisitor } from './visitor';

export interface Shelf {
  id: string;
  title: string;
  open: boolean;
  has: boolean;
}

export function CollectButton({ id, shelves }: { id: string; shelves: Shelf[] }) {
  const visitor = useVisitor();
  const router = useRouter();
  const here = usePathname();
  const dialog = useRef<HTMLDialogElement>(null);
  const [problem, setProblem] = useState('');

  async function run(action: () => Promise<unknown>) {
    setProblem('');
    try {
      await action();
      router.refresh();
    } catch (error) {
      setProblem(messageOf(error));
    }
  }

  function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    void run(async () => {
      const body = { title: data.get('title'), open: data.get('closed') === null };
      const made = await send<{ id: string }>('POST', '/api/collections', body);
      await send('PUT', `/api/collections/${made.id}/items/${id}`);
      form.reset();
    });
  }

  return (
    <>
      <Button
        look="quiet"
        onClick={() => {
          if (visitor) dialog.current?.showModal();
          else router.push(`/sign-in?next=${encodeURIComponent(here)}`);
        }}
      >
        {shelves.some(({ has }) => has) ? 'Collected' : 'Collect'}
      </Button>
      <dialog
        ref={dialog}
        aria-labelledby="collect"
        className="m-auto w-[min(440px,calc(100vw-40px))] rounded-sm border border-line bg-room p-6 text-[13px] text-text backdrop:bg-black/70"
      >
        <h2 id="collect" className="text-[17px] font-medium">
          Your collections
        </h2>
        {shelves.length > 0 && (
          <ul className="mt-4 grid max-h-[40dvh] gap-2 overflow-y-auto">
            {shelves.map((shelf) => (
              <li key={shelf.id}>
                <label className="flex cursor-pointer items-center gap-2 py-0.5">
                  <input
                    type="checkbox"
                    checked={shelf.has}
                    onChange={() =>
                      run(() =>
                        send(
                          shelf.has ? 'DELETE' : 'PUT',
                          `/api/collections/${shelf.id}/items/${id}`,
                        ),
                      )
                    }
                    className="size-4 accent-text"
                  />
                  {shelf.title}
                  {!shelf.open && <span className="text-quiet">Only you</span>}
                </label>
              </li>
            ))}
          </ul>
        )}
        <form onSubmit={create} className="mt-5 grid gap-4 border-t border-line pt-5">
          <Field label="New collection">
            <input name="title" required maxLength={60} className={inputClass} />
          </Field>
          <label className="flex cursor-pointer items-center gap-2">
            <input type="checkbox" name="closed" className="size-4 accent-text" />
            Only I can see it
          </label>
          <Problem>{problem}</Problem>
          <div className="flex gap-3">
            <Button type="submit">Make it and add the piece</Button>
            <Button look="quiet" onClick={() => dialog.current?.close()}>
              Close
            </Button>
          </div>
        </form>
      </dialog>
    </>
  );
}
