'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { messageOf, send } from '@/lib/api';
import { Button, Problem } from './ui';

export function AdminButtons({
  path,
  actions,
}: {
  path: string;
  actions: [action: string, label: string][];
}) {
  const router = useRouter();
  const [problem, setProblem] = useState('');
  return (
    <div className="flex flex-wrap items-center gap-3">
      {actions.map(([action, label]) => (
        <Button
          key={action}
          look="quiet"
          onClick={() =>
            send('POST', `/api/admin/${path}`, { action }).then(
              () => router.refresh(),
              (error) => setProblem(messageOf(error)),
            )
          }
        >
          {label}
        </Button>
      ))}
      <Problem>{problem}</Problem>
    </div>
  );
}
