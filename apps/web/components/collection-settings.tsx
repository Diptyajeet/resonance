'use client';

import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { messageOf, send } from '@/lib/api';
import { Button, Field, inputClass, Problem } from './ui';

export function CollectionSettings({
  id,
  title,
  open,
}: {
  id: string;
  title: string;
  open: boolean;
}) {
  const router = useRouter();
  const [note, setNote] = useState('');
  const [problem, setProblem] = useState('');
  const [asking, setAsking] = useState(false);
  const fail = (error: unknown) => setProblem(messageOf(error));

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const body = { title: data.get('title'), open: data.get('closed') === null };
    setProblem('');
    send('PATCH', `/api/collections/${id}`, body).then(() => {
      setNote('Saved.');
      router.refresh();
    }, fail);
  }

  return (
    <section aria-label="Settings" className="mt-16 max-w-[440px] border-t border-line pt-8">
      <form onSubmit={save} className="grid gap-4">
        <Field label="Name">
          <input name="title" defaultValue={title} required maxLength={60} className={inputClass} />
        </Field>
        <label className="flex cursor-pointer items-center gap-2">
          <input
            type="checkbox"
            name="closed"
            defaultChecked={!open}
            className="size-4 accent-text"
          />
          Only I can see it
        </label>
        <Problem>{problem}</Problem>
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit">Save</Button>
          <Button
            look="quiet"
            onClick={() =>
              asking
                ? send('DELETE', `/api/collections/${id}`).then(() => {
                    router.push('/studio');
                    router.refresh();
                  }, fail)
                : setAsking(true)
            }
          >
            {asking ? 'Delete it for good' : 'Delete the collection'}
          </Button>
          <span role="status" className="text-quiet">
            {asking ? 'The pieces themselves stay where they are.' : note}
          </span>
        </div>
      </form>
    </section>
  );
}
