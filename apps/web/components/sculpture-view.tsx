'use client';

import type { Form } from '@resonance/form';
import { formatTime } from '@resonance/shared';
import Link from 'next/link';
import {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  ViewTransition,
  type ReactNode,
} from 'react';
import { describe, madeOf } from '@/lib/describe';
import { STAGES } from '@/lib/growth';
import { loadForm } from '@/lib/load-form';
import { Player } from '@/lib/player';
import { noteAt, type Note } from '@/lib/notes';
import type { Work } from '@/lib/works';
import { PlayerContext } from './player-context';
import { QualityMenu } from './quality-menu';
import { SiteHeader } from './site-header';
import { Stage } from './stage';
import { PlayButton, Scrubber, usePlayerState } from './transport';

interface Props {
  work: Work;
  /** The entrance shows one button. The rest arrives once something plays. */
  entrance?: boolean;
  next?: { slug: string; title: string };
  /** The person who made it. */
  by?: string;
  /** Shows it growing from what was measured first to what was measured last. */
  grow?: boolean;
  /** Leaves room to see that more follows below. */
  short?: boolean;
  /** Where to report that somebody pressed play. */
  countAt?: string;
  /** Comments, shown for a moment when the music reaches them. */
  notes?: Note[];
  children?: ReactNode;
}

/** One stage of growth, and a moment to look at it. */
const STAGE_TIME = 2600;
const GROWING = {
  rhythm: 'The rhythm makes the spine',
  pitch: 'Pitch gives it colour',
  energy: 'Energy gives it mass',
};

export function SculptureView(props: Props) {
  const {
    work,
    entrance = false,
    next,
    by,
    grow = false,
    short = false,
    countAt,
    notes = [],
    children,
  } = props;
  const [player, setPlayer] = useState<Player>();
  const [form, setForm] = useState<Form>();
  const [reading, setReading] = useState(false);
  const markers = useRef<(HTMLElement | null)[]>([]);
  const state = usePlayerState(player);
  const started = state !== 'idle';
  const { slug, title, family, material, moment, duration, analysis, audio } = work;
  const [grown, setGrown] = useState(grow ? 0 : STAGES.length);
  const stage = STAGES[grown];
  const [shown, setShown] = useState(false);
  const onShown = useCallback(() => setShown(true), []);

  useEffect(() => {
    const created = new Player(audio, duration);
    setPlayer(created);
    return () => {
      created.dispose();
      setPlayer(undefined);
    };
  }, [audio, duration]);

  useEffect(() => {
    if (!stage || !shown) return;
    const timer = setTimeout(() => setGrown((count) => count + 1), STAGE_TIME);
    return () => clearTimeout(timer);
  }, [stage, shown]);

  useEffect(() => {
    // Only a number in the maker's studio. Nothing depends on it, so a failure is fine.
    if (started && countAt) void fetch(countAt, { method: 'POST' }).catch(() => {});
  }, [started, countAt]);

  // The labels come from the form itself, not from the 3D view, so they work without it.
  const toggleReading = () => {
    setReading((on) => !on);
    if (!form) loadForm({ analysis, family }).then(setForm, () => setReading(false));
  };

  const pieces = useMemo(
    () => [{ analysis, family, material, moment, duration, stage }],
    [analysis, family, material, moment, duration, stage],
  );
  const facts = [
    ['Tempo', work.tempo === null ? 'Pulse unclear' : `${work.tempo} BPM`],
    ['Key', work.key],
    ['Length', formatTime(duration)],
  ];
  const full = !entrance || started;

  const view = (
    <main
      data-meter={started ? player?.transport : undefined}
      className={`relative min-h-[560px] overflow-hidden text-[13px] ${short ? 'h-[88dvh]' : 'h-dvh'}`}
    >
      <ViewTransition name={`work-${slug}`} default="none" share="auto">
        <div className="absolute inset-0">
          <Suspense fallback={null}>
            <Stage
              still={work.still}
              pieces={pieces}
              label={describe(title, family, material)}
              player={player}
              markers={markers}
              onShown={onShown}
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

      <SiteHeader over>
        {next && (
          <Link
            href={`/works/${next.slug}`}
            className="hidden py-1 text-quiet underline-offset-4 hover:underline sm:block"
          >
            Next: {next.title}
          </Link>
        )}
      </SiteHeader>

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
        {stage && (
          <p role="status" className="text-[17px]">
            {shown ? GROWING[stage] : 'Making its form'}
          </p>
        )}
        <div className={`flex items-end justify-between gap-6 ${stage ? 'invisible' : ''}`}>
          <div>
            <h1 className="text-[22px] leading-tight font-medium">{title}</h1>
            <p className="mt-1 text-quiet">
              {madeOf(family, material)}
              {by && <span className="block">Grown by {by}</span>}
            </p>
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
        {started && notes.length > 0 && player && <PassingNote player={player} notes={notes} />}
        <div className={`flex min-h-12 items-center gap-4 ${stage ? 'invisible' : ''}`}>
          <PlayButton player={player} title={title} />
          {full && player && <Scrubber player={player} cuts={work.cuts} />}
        </div>
        <p role="status" className="empty:hidden">
          {state === 'error' && 'This track could not be played. Press play to try again.'}
        </p>
      </section>
    </main>
  );
  return (
    <PlayerContext value={player}>
      {view}
      {children}
    </PlayerContext>
  );
}

/** Hidden from screen readers, which have the whole list below and need no interruptions. */
function PassingNote({ player, notes }: { player: Player; notes: Note[] }) {
  const [note, setNote] = useState<Note>();
  useEffect(() => {
    const look = () => setNote(noteAt(notes, player.time()));
    const timer = setInterval(look, 250);
    const stop = player.subscribe(look);
    return () => {
      clearInterval(timer);
      stop();
    };
  }, [player, notes]);
  return (
    <p
      aria-hidden
      className={`h-10 max-w-[52ch] overflow-hidden transition-opacity duration-300 ${note ? 'opacity-100' : 'opacity-0'}`}
    >
      {note && (
        <>
          <span className="text-quiet">{note.name}</span> {note.text}
        </>
      )}
    </p>
  );
}
