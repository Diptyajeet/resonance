'use client';

import type { Form } from '@resonance/form';
import { formatTime, PRODUCT_NAME } from '@resonance/shared';
import Link from 'next/link';
import { Suspense, useEffect, useMemo, useRef, useState, ViewTransition } from 'react';
import { describe, FAMILY_NAMES } from '@/lib/describe';
import { loadForm } from '@/lib/load-form';
import { Player } from '@/lib/player';
import type { Work } from '@/lib/works';
import { QualityMenu } from './quality-menu';
import { Stage } from './stage';
import { PlayButton, Scrubber, usePlayerState } from './transport';

interface Props {
  work: Work;
  /** The entrance shows one button. The rest arrives once something plays. */
  entrance?: boolean;
  next?: { slug: string; title: string };
}

export function SculptureView({ work, entrance = false, next }: Props) {
  const [player, setPlayer] = useState<Player>();
  const [form, setForm] = useState<Form>();
  const [reading, setReading] = useState(false);
  const markers = useRef<(HTMLElement | null)[]>([]);
  const state = usePlayerState(player);
  const started = state !== 'idle';
  const { slug, title, family, moment, duration } = work;

  useEffect(() => {
    const created = new Player(`/tracks/${slug}.mp3`, duration);
    setPlayer(created);
    return () => {
      created.dispose();
      setPlayer(undefined);
    };
  }, [slug, duration]);

  // The labels come from the form itself, not from the 3D view, so they work without it.
  const toggleReading = () => {
    setReading((on) => !on);
    if (!form) loadForm({ slug, family }).then(setForm, () => setReading(false));
  };

  const pieces = useMemo(
    () => [{ slug, family, moment, duration }],
    [slug, family, moment, duration],
  );
  const facts = [
    ['Tempo', work.tempo === null ? 'Pulse unclear' : `${work.tempo} BPM`],
    ['Key', work.key],
    ['Length', formatTime(duration)],
  ];
  const full = !entrance || started;

  return (
    <main
      data-meter={started ? player?.transport : undefined}
      className="relative h-dvh min-h-[560px] overflow-hidden text-[13px]"
    >
      <ViewTransition name={`work-${slug}`} default="none" share="auto">
        <div className="absolute inset-0">
          <Suspense fallback={null}>
            <Stage
              still={slug}
              pieces={pieces}
              label={describe(title, family)}
              player={player}
              markers={markers}
            />
          </Suspense>
        </div>
      </ViewTransition>

      {reading &&
        form?.features.map((feature, i) => (
          <span
            key={feature.id}
            ref={(element) => {
              markers.current[i] = element;
            }}
            aria-hidden
            className="marker pointer-events-none absolute top-0 left-0 opacity-0"
          >
            <span className="absolute -top-2.5 -left-2.5 grid size-5 place-items-center rounded-full bg-text text-[11px] font-semibold text-room">
              {i + 1}
            </span>
          </span>
        ))}

      <header className="pointer-events-none absolute inset-x-5 top-5 flex items-center justify-between gap-4 md:inset-x-10 md:top-8 *:pointer-events-auto">
        <Link href="/" className="py-1 font-medium">
          {PRODUCT_NAME}
        </Link>
        <nav aria-label="Main" className="flex items-center gap-5">
          <Link href="/works" className="py-1 text-quiet underline-offset-4 hover:underline">
            All works
          </Link>
          {next && (
            <Link
              href={`/works/${next.slug}`}
              className="hidden py-1 text-quiet underline-offset-4 hover:underline sm:block"
            >
              Next: {next.title}
            </Link>
          )}
        </nav>
      </header>

      {reading && form && (
        <section
          aria-labelledby="read"
          className="absolute inset-x-5 top-16 max-h-[25dvh] overflow-y-auto mask-[linear-gradient(#000_85%,transparent)] pb-6 md:mask-none md:pb-0 md:inset-x-auto md:top-1/2 md:right-10 md:max-h-none md:w-64 md:-translate-y-1/2"
        >
          <h2 id="read" className="sr-only">
            What each part means
          </h2>
          <ol className="grid gap-3 md:gap-5">
            {form.features.map((feature, i) => (
              <li key={feature.id}>
                <button
                  type="button"
                  onClick={() => player?.seek(feature.time * duration)}
                  className="group grid w-full cursor-pointer grid-cols-[1.75rem_1fr] text-left"
                >
                  <span className="grid size-5 place-items-center rounded-full border border-quiet text-[11px]">
                    {i + 1}
                  </span>
                  <span>
                    <span className="font-medium underline-offset-4 group-hover:underline">
                      {feature.title}
                    </span>{' '}
                    <span className="text-quiet">{formatTime(feature.time * duration)}</span>
                    <span className="mt-0.5 block text-quiet">{feature.cause}</span>
                  </span>
                </button>
              </li>
            ))}
          </ol>
        </section>
      )}

      <section className="pointer-events-none absolute inset-x-5 bottom-5 grid gap-5 md:inset-x-10 md:bottom-8 *:pointer-events-auto">
        <div className="flex items-end justify-between gap-6">
          <div>
            <h1 className="text-[22px] leading-tight font-medium">{title}</h1>
            <p className="mt-1 text-quiet">{FAMILY_NAMES[family]}</p>
            <dl
              className={`mt-4 grid-cols-[4.5rem_auto] gap-y-1 ${reading ? 'hidden md:grid' : 'grid'}`}
            >
              {facts.map(([name, value]) => (
                <div key={name} className="contents">
                  <dt className="text-quiet">{name}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
          </div>
          {full && (
            <div className="flex flex-col items-end gap-3 md:flex-row md:items-center md:gap-6">
              <QualityMenu />
              <button
                type="button"
                aria-pressed={reading}
                onClick={toggleReading}
                className="h-8 cursor-pointer rounded-sm border border-line px-3 aria-pressed:border-text aria-pressed:bg-text aria-pressed:text-room"
              >
                Read the form
              </button>
            </div>
          )}
        </div>
        <div className="flex min-h-12 items-center gap-4">
          <PlayButton player={player} title={title} />
          {full && player && <Scrubber player={player} cuts={work.cuts} />}
        </div>
        <p role="status" className="empty:hidden">
          {state === 'error' && 'This track could not be played. Press play to try again.'}
        </p>
      </section>
    </main>
  );
}
