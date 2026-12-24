'use client';

import { useState, type FormEvent } from 'react';
import { authClient } from '@/lib/auth-client';
import { Button, Field, inputClass, Problem } from './ui';

export function AccountActions() {
  const [problem, setProblem] = useState('');

  async function remove(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const password = String(new FormData(event.currentTarget).get('password'));
    const { error } = await authClient.deleteUser({ password });
    if (error) setProblem(error.message ?? 'The account could not be deleted. Try again.');
    else window.location.assign('/');
  }

  return (
    <>
      <Button
        look="quiet"
        className="justify-self-start"
        onClick={() => authClient.signOut().then(() => window.location.assign('/'))}
      >
        Sign out
      </Button>
      <section className="mt-6 grid gap-3 border-t border-line pt-6">
        <h2 className="font-medium">Your data</h2>
        <p>
          A file with your profile, your sculptures and their measurements, and your likes, comments
          and collections. It has links to your tracks that work for one hour.
        </p>
        <a
          href="/api/account/export"
          download
          className="justify-self-start underline underline-offset-4"
        >
          Download it
        </a>
      </section>
      <section className="mt-6 border-t border-line pt-6">
        <h2 className="font-medium">Delete the account</h2>
        <form onSubmit={remove} className="mt-3 grid gap-4">
          <p>This deletes your sculptures and tracks for good. Nobody can bring them back.</p>
          <Field label="Your password">
            <input
              name="password"
              type="password"
              required
              autoComplete="current-password"
              className={inputClass}
            />
          </Field>
          <Problem>{problem}</Problem>
          <Button type="submit" look="quiet" className="justify-self-start">
            Delete everything
          </Button>
        </form>
      </section>
    </>
  );
}
