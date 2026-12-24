'use client';

import { usePathname, useRouter } from 'next/navigation';
import { startTransition, useOptimistic, useState } from 'react';
import { messageOf, send } from '@/lib/api';
import { Button, Problem } from './ui';
import { useVisitor } from './visitor';

interface Props {
  /** PUT switches it on, DELETE switches it off. */
  path: string;
  on: boolean;
  total: number;
  words: { off: string; on: string; one: string; many: string };
}

/** Like and follow. Changes at once, and goes back if it could not be saved. */
export function Toggle({ path, on, total, words }: Props) {
  const visitor = useVisitor();
  const router = useRouter();
  const here = usePathname();
  const [problem, setProblem] = useState('');
  const [now, setNow] = useOptimistic({ on, total });
  const toggle = () => {
    if (!visitor) return router.push(`/sign-in?next=${encodeURIComponent(here)}`);
    startTransition(async () => {
      setNow({ on: !now.on, total: now.total + (now.on ? -1 : 1) });
      setProblem('');
      try {
        await send(now.on ? 'DELETE' : 'PUT', path);
        router.refresh();
      } catch (error) {
        setProblem(messageOf(error));
      }
    });
  };
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button look={now.on ? 'main' : 'quiet'} aria-pressed={now.on} onClick={toggle}>
        {now.on ? words.on : words.off}
      </Button>
      <span className="text-quiet">
        {now.total === 1 ? `1 ${words.one}` : `${now.total.toLocaleString('en')} ${words.many}`}
      </span>
      <Problem>{problem}</Problem>
    </div>
  );
}
