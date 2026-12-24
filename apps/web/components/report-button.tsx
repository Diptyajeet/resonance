'use client';

import Link from 'next/link';
import { useId, useRef, useState, type FormEvent } from 'react';
import { messageOf, send } from '@/lib/api';
import { Button, Field, inputClass, Problem } from './ui';

const REASONS = [
  ['copyright', 'It uses music without permission'],
  ['offensive', 'It is hateful or harmful'],
  ['spam', 'It is spam'],
  ['other', 'Something else'],
];

/** `path` is what the report is about, such as sculptures/<id>. */
export function ReportButton({ path, what }: { path: string; what: 'piece' | 'comment' }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [problem, setProblem] = useState('');
  const [sent, setSent] = useState(false);
  const title = useId();
  const form = useId();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    try {
      await send('POST', `/api/${path}/report`, data);
      setSent(true);
    } catch (error) {
      setProblem(messageOf(error));
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => dialog.current?.showModal()}
        className="cursor-pointer py-1 text-quiet underline-offset-4 hover:underline"
      >
        Report this {what}
      </button>
      <dialog
        ref={dialog}
        aria-labelledby={title}
        className="m-auto w-[min(440px,calc(100vw-40px))] rounded-sm border border-line bg-room p-6 text-[13px] text-text backdrop:bg-black/70"
      >
        <h2 id={title} className="text-[17px] font-medium">
          Report this {what}
        </h2>
        {sent ? (
          <p role="status" className="mt-4">
            Thank you. Someone will look at it.
          </p>
        ) : (
          <form id={form} onSubmit={submit} className="mt-4 grid gap-4">
            <Field label="What is wrong?">
              <select name="reason" className={`${inputClass} bg-room`}>
                {REASONS.map(([value, text]) => (
                  <option key={value} value={value}>
                    {text}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Details, if they help">
              <textarea name="details" rows={3} maxLength={1000} className={inputClass} />
            </Field>
            <p className="text-quiet">
              Is it your own music?{' '}
              <Link href="/takedown" className="underline underline-offset-4">
                Ask us to take it down
              </Link>
            </p>
            <Problem>{problem}</Problem>
          </form>
        )}
        <div className="mt-5 flex gap-3">
          {!sent && (
            <Button type="submit" form={form}>
              Send
            </Button>
          )}
          <Button look="quiet" onClick={() => dialog.current?.close()}>
            Close
          </Button>
        </div>
      </dialog>
    </>
  );
}
