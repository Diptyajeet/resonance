'use client';

import { useRef, useState } from 'react';
import { Button } from './ui';

/** The lines that show a piece on another website. */
export function EmbedCode({ address, title }: { address: string; title: string }) {
  const box = useRef<HTMLTextAreaElement>(null);
  const [note, setNote] = useState('');
  const safe = title.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  const code = `<iframe src="${address}" title="${safe}" width="480" height="600" style="border:0;max-width:100%" allow="autoplay" loading="lazy"></iframe>`;
  return (
    <details>
      <summary className="cursor-pointer py-1 text-quiet underline-offset-4 hover:underline">
        Show it on your own website
      </summary>
      <div className="mt-2 grid justify-items-start gap-3">
        <textarea
          ref={box}
          readOnly
          rows={4}
          value={code}
          aria-label="Code for your website"
          onFocus={(event) => event.target.select()}
          className="w-full rounded-sm border border-line bg-transparent p-3 font-mono text-[12px]"
        />
        <Button
          look="quiet"
          onClick={() =>
            navigator.clipboard.writeText(code).then(
              () => setNote('Copied.'),
              () => {
                box.current?.select();
                setNote('Press Ctrl+C to copy.');
              },
            )
          }
        >
          Copy
        </Button>
        <p role="status" className="text-quiet empty:hidden">
          {note}
        </p>
      </div>
    </details>
  );
}
