'use client';

import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { authClient } from '@/lib/auth-client';
import { Button, Field, inputClass, Problem } from './ui';

export type AuthMode = 'sign-in' | 'sign-up' | 'forgot' | 'reset';

const WORDS: Record<AuthMode, string> = {
  'sign-in': 'Sign in',
  'sign-up': 'Make an account',
  forgot: 'Send me a link',
  reset: 'Save the new password',
};

interface Props {
  mode: AuthMode;
  /** Where to go afterwards. Already checked by the page. */
  next: string;
  token?: string;
  /** Mail is printed in the terminal instead of being sent. */
  local: boolean;
}

export function AuthForm({ mode, next, token, local }: Props) {
  const [problem, setProblem] = useState('');
  const [sentTo, setSentTo] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const value = (name: string) => String(data.get(name) ?? '');
    const email = value('email');
    const password = value('password');
    setBusy(true);
    setProblem('');
    const run = {
      'sign-in': () => authClient.signIn.email({ email, password, callbackURL: next }),
      'sign-up': () =>
        authClient.signUp.email({ name: value('name'), email, password, callbackURL: next }),
      forgot: () => authClient.requestPasswordReset({ email, redirectTo: '/reset-password' }),
      reset: () => authClient.resetPassword({ newPassword: password, token }),
    }[mode];
    const { error } = await run().catch(() => ({
      error: { status: 0, message: 'There is no connection. Check it and try again.' },
    }));
    setBusy(false);
    if (error?.status === 403 && mode === 'sign-in') setSentTo(email);
    else if (error?.status === 429) setProblem('Too many tries. Wait a minute and try again.');
    else if (error) setProblem(error.message ?? 'Something went wrong. Try again.');
    else if (mode === 'sign-up' || mode === 'forgot') setSentTo(email);
    // A full load, so that every part of the page knows about the new session.
    else window.location.assign(mode === 'reset' ? '/sign-in' : next);
  }

  if (sentTo) {
    return (
      <p role="status">
        {mode === 'forgot'
          ? `If ${sentTo} has an account, a link is on its way.`
          : `Open the link we sent to ${sentTo} to confirm your address.`}
        {local && ' This copy runs on your own computer, so the message is in its terminal.'}
      </p>
    );
  }

  return (
    <form onSubmit={submit} className="grid gap-5">
      {mode === 'sign-up' && (
        <Field label="Name" hint="Shown beside your sculptures.">
          <input name="name" required maxLength={60} autoComplete="name" className={inputClass} />
        </Field>
      )}
      {mode !== 'reset' && (
        <Field label="Email">
          <input name="email" type="email" required autoComplete="email" className={inputClass} />
        </Field>
      )}
      {mode !== 'forgot' && (
        <Field
          label={mode === 'reset' ? 'New password' : 'Password'}
          hint={mode === 'sign-in' ? undefined : 'At least 10 characters.'}
        >
          <input
            name="password"
            type="password"
            required
            minLength={mode === 'sign-in' ? 1 : 10}
            autoComplete={mode === 'sign-in' ? 'current-password' : 'new-password'}
            className={inputClass}
          />
        </Field>
      )}
      <Problem>{problem}</Problem>
      <Button type="submit" disabled={busy}>
        {WORDS[mode]}
      </Button>
      {mode === 'sign-in' && (
        <p className="flex justify-between text-quiet">
          <Link
            className="underline underline-offset-4"
            href={`/sign-up?next=${encodeURIComponent(next)}`}
          >
            Make an account
          </Link>
          <Link className="underline underline-offset-4" href="/forgot-password">
            Forgot your password?
          </Link>
        </p>
      )}
      {mode === 'sign-up' && (
        <p className="text-quiet">
          Already have one?{' '}
          <Link
            className="underline underline-offset-4"
            href={`/sign-in?next=${encodeURIComponent(next)}`}
          >
            Sign in
          </Link>
        </p>
      )}
    </form>
  );
}
