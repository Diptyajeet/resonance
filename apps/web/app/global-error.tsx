'use client';

import './globals.css';
import { Button, Sheet } from '@/components/ui';

/** For when even the frame around every page cannot be made. */
export default function GlobalError({ reset }: { reset: () => void }) {
  return (
    <html lang="en">
      <body>
        <title>Something went wrong</title>
        <Sheet title="Something went wrong">
          <p>The site cannot answer right now. Your work is safe.</p>
          <Button onClick={reset} className="justify-self-start">
            Try again
          </Button>
        </Sheet>
      </body>
    </html>
  );
}
