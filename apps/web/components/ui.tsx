import type { ComponentProps, ReactNode } from 'react';

const BUTTONS = {
  main: 'bg-text text-room hover:bg-white',
  quiet: 'border border-line hover:border-quiet',
};

export function Button({
  look = 'main',
  className = '',
  ...rest
}: ComponentProps<'button'> & { look?: keyof typeof BUTTONS }) {
  return (
    <button
      type="button"
      className={`h-10 cursor-pointer rounded-sm px-4 text-[13px] font-medium transition-colors disabled:cursor-default disabled:opacity-50 ${BUTTONS[look]} ${className}`}
      {...rest}
    />
  );
}

export const inputClass =
  'w-full rounded-sm border border-[#6d6a63] bg-transparent px-3 py-2 text-[15px] placeholder:text-quiet';

export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <label className="grid gap-1.5">
      <span className="font-medium">{label}</span>
      {children}
      {hint && <span className="text-quiet">{hint}</span>}
    </label>
  );
}

/** Read out as soon as it appears. */
export const Problem = ({ children }: { children: ReactNode }) => (
  <p role="alert" className="border-l-2 border-[#e0745c] pl-3 empty:hidden">
    {children}
  </p>
);

/** A narrow page of text or a form. */
export function Sheet({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="mx-auto max-w-[440px] px-5 pt-16 pb-24 text-[13px] leading-relaxed md:pt-24">
      <h1 className="text-[22px] leading-tight font-medium">{title}</h1>
      <div className="mt-6 grid gap-5">{children}</div>
    </main>
  );
}
