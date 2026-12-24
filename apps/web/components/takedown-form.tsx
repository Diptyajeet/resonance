'use client';

import { useState, type FormEvent } from 'react';
import { messageOf, send } from '@/lib/api';
import { Button, Field, inputClass, Problem } from './ui';

export function TakedownForm() {
  const [problem, setProblem] = useState('');
  const [state, setState] = useState<'open' | 'busy' | 'sent'>('open');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const { honest, ...data } = Object.fromEntries(new FormData(event.currentTarget));
    setState('busy');
    setProblem('');
    try {
      await send('POST', '/api/takedowns', { ...data, honest: honest === 'on' });
      setState('sent');
    } catch (error) {
      setProblem(messageOf(error));
      setState('open');
    }
  }

  if (state === 'sent') {
    return <p role="status">We have your request and will answer by email.</p>;
  }
  return (
    <form onSubmit={submit} className="mt-4 grid gap-5 border-t border-line pt-8">
      <Field label="Link to the piece">
        <input name="link" required maxLength={500} className={inputClass} />
      </Field>
      <Field label="Which work is yours?" hint="The title, and where it was published.">
        <textarea name="work" required rows={3} maxLength={2000} className={inputClass} />
      </Field>
      <Field label="Your name">
        <input name="name" required maxLength={120} autoComplete="name" className={inputClass} />
      </Field>
      <Field label="Email">
        <input name="email" type="email" required autoComplete="email" className={inputClass} />
      </Field>
      <label className="flex cursor-pointer gap-3">
        <input
          name="honest"
          type="checkbox"
          required
          className="mt-0.5 size-4 shrink-0 accent-text"
        />
        <span>This is true, and I own the work or act for its owner.</span>
      </label>
      <Problem>{problem}</Problem>
      <Button type="submit" disabled={state === 'busy'} className="justify-self-start">
        Send the request
      </Button>
    </form>
  );
}
