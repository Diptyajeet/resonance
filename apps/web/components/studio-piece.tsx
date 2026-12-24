'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { startTransition, useEffect, useOptimistic, useState } from 'react';
import type { Family } from '@resonance/form';
import { messageOf, send } from '@/lib/api';
import { FAMILY_NAMES, MATERIAL_NAMES, materialOf } from '@/lib/describe';
import type { Material } from '@/lib/materials';
import { sentence, type News } from '@/lib/progress';
import type { Work } from '@/lib/works';
import { ExportPiece } from './export-piece';
import { SculptureView } from './sculpture-view';
import { SiteHeader } from './site-header';
import { Button, inputClass, Problem } from './ui';

type Visibility = 'private' | 'unlisted' | 'public';

const VISIBILITY: Record<Visibility, [name: string, meaning: string]> = {
  private: ['Private', 'Only you can see it'],
  unlisted: ['Unlisted', 'Anyone with the link can see it'],
  public: ['Public', 'Anyone can find it in the gallery'],
};

interface Props {
  id: string;
  title: string;
  owner: string;
  /** Null until the track has been measured. */
  work: Work | null;
  news: News;
  visibility: Visibility;
  removed: boolean;
  link: string;
  /** What the page suggests when the piece is still private. */
  suggested: Visibility;
}

export function StudioPiece(props: Props) {
  const { work, news, id, title } = props;
  // True when the visitor was here while it was measured. Then they see it grow.
  const [watched] = useState(work === null);
  if (!work) return <Measuring id={id} title={title} first={news} />;
  return (
    <SculptureView work={work} grow={watched} short>
      <Editor {...props} work={work} />
    </SculptureView>
  );
}

function Measuring({ id, title, first }: { id: string; title: string; first: News }) {
  const router = useRouter();
  const [news, setNews] = useState(first);
  const over = news.state === 'failed' || news.state === 'dead';

  useEffect(() => {
    if (over) return;
    // Reconnects by itself if the connection drops.
    const events = new EventSource(`/api/sculptures/${id}/progress`);
    events.onmessage = ({ data }: MessageEvent<string>) => {
      const latest = JSON.parse(data) as News;
      setNews(latest);
      if (latest.state === 'queued' || latest.state === 'running') return;
      events.close();
      if (latest.state === 'done') router.refresh();
    };
    return () => events.close();
  }, [id, over, router]);

  const { facts, progress, stage, state } = news;
  const share =
    state === 'done'
      ? 1
      : stage === 'measure'
        ? progress * 0.9
        : state === 'queued' || stage === 'fetch' || stage === 'decode'
          ? 0
          : 0.95;
  return (
    <>
      <SiteHeader />
      <main className="mx-auto grid max-w-[440px] gap-6 px-5 pt-[22dvh] pb-24 text-[13px]">
        <h1 className="text-[22px] leading-tight font-medium">{title}</h1>
        {!over && <progress value={share} max={1} aria-label="Analysis" className="bar" />}
        <p role={over ? 'alert' : 'status'}>{sentence(news)}</p>
        {(facts.tempo || facts.key) && (
          <dl className="grid grid-cols-[4.5rem_auto] gap-y-1">
            {facts.tempo && (
              <>
                <dt className="text-quiet">Tempo</dt>
                <dd>{facts.tempo}</dd>
              </>
            )}
            {facts.key && (
              <>
                <dt className="text-quiet">Key</dt>
                <dd>{facts.key}</dd>
              </>
            )}
          </dl>
        )}
        {over ? (
          <div className="flex flex-wrap gap-3">
            <Link
              href="/create"
              className="inline-flex h-10 items-center rounded-sm bg-text px-4 font-medium text-room"
            >
              Try another track
            </Link>
            <Delete id={id} />
          </div>
        ) : (
          <p className="text-quiet">
            You can leave this page. The piece will be in your{' '}
            <Link href="/studio" className="underline underline-offset-4">
              studio
            </Link>
            .
          </p>
        )}
      </main>
    </>
  );
}

function Editor({ id, owner, work, visibility, removed, link, suggested }: Props & { work: Work }) {
  const router = useRouter();
  const [problem, setProblem] = useState('');
  const [note, setNote] = useState('');
  const material = materialOf(work.family, work.material);

  async function save(changes: Record<string, unknown>, done: string) {
    setProblem('');
    try {
      await send('PATCH', `/api/sculptures/${id}`, changes);
      setNote(done);
      router.refresh();
    } catch (error) {
      setNote('');
      setProblem(messageOf(error));
    }
  }

  if (removed) {
    return (
      <section
        aria-label="Settings"
        className="grid gap-5 border-t border-line px-5 py-10 text-[13px] md:px-10"
      >
        <Problem>This piece was removed after a takedown request. Only you can see it.</Problem>
        <Delete id={id} />
      </section>
    );
  }

  return (
    <section
      aria-label="Settings"
      className="grid gap-x-16 gap-y-10 border-t border-line px-5 py-10 text-[13px] md:grid-cols-2 md:px-10"
    >
      <form
        className="grid content-start gap-1.5"
        onSubmit={(event) => {
          event.preventDefault();
          void save({ title: new FormData(event.currentTarget).get('title') }, 'Name saved.');
        }}
      >
        <label htmlFor="title" className="font-medium">
          Name
        </label>
        <div className="flex max-w-[440px] gap-3">
          <input
            id="title"
            name="title"
            defaultValue={work.title}
            required
            maxLength={80}
            className={inputClass}
          />
          <Button type="submit" look="quiet">
            Save
          </Button>
        </div>
      </form>

      <Choice
        name="family"
        label="Family"
        value={work.family}
        options={Object.entries(FAMILY_NAMES) as [Family, string][]}
        // A new family starts with its own usual material.
        onChoose={(family) => save({ family }, `Changed to ${FAMILY_NAMES[family]}.`)}
      />
      <Choice
        name="visibility"
        label="Who can see it"
        value={visibility}
        options={(Object.keys(VISIBILITY) as Visibility[]).map((key) => [
          key,
          VISIBILITY[key][0],
          VISIBILITY[key][1],
        ])}
        onChoose={(next) => save({ visibility: next }, `${VISIBILITY[next][1]}.`)}
      />
      <Choice
        name="material"
        label="Material"
        value={material}
        options={(Object.entries(MATERIAL_NAMES) as [Material, string][]).map(([key, name]) => [
          key,
          name[0]!.toUpperCase() + name.slice(1),
        ])}
        onChoose={(next) => save({ material: next }, `Changed to ${MATERIAL_NAMES[next]}.`)}
      />

      <div className="grid justify-items-start gap-4">
        {visibility === 'private' ? (
          <Button onClick={() => save({ visibility: suggested }, `${VISIBILITY[suggested][1]}.`)}>
            {suggested === 'public' ? 'Publish' : 'Share with a link'}
          </Button>
        ) : (
          <p>
            <Link href={`/s/${id}`} className="break-all underline underline-offset-4">
              {link}
            </Link>
          </p>
        )}
        <p role="status" className="min-h-5 text-quiet">
          {note}
        </p>
        <Problem>{problem}</Problem>
      </div>
      <div className="md:row-span-2">
        <ExportPiece work={work} maker={owner} />
      </div>
      <div className="md:self-end">
        <Delete id={id} />
      </div>
    </section>
  );
}

function Choice<T extends string>({
  name,
  label,
  value,
  options,
  onChoose,
}: {
  name: string;
  label: string;
  value: T;
  options: [value: T, name: string, meaning?: string][];
  onChoose: (value: T) => Promise<void>;
}) {
  // Shown at once. If saving fails, React goes back to the saved value.
  const [chosen, setChosen] = useOptimistic(value);
  return (
    <fieldset>
      <legend className="mb-2 font-medium">{label}</legend>
      <div className="flex flex-wrap gap-x-6 gap-y-2">
        {options.map(([option, text, meaning]) => (
          <label key={option} className="flex cursor-pointer gap-2 py-0.5">
            <input
              type="radio"
              name={name}
              value={option}
              checked={option === chosen}
              onChange={() =>
                startTransition(async () => {
                  setChosen(option);
                  await onChoose(option);
                })
              }
              className="mt-0.5 size-4 accent-text"
            />
            <span>
              {text}
              {meaning && <span className="block text-quiet">{meaning}</span>}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function Delete({ id }: { id: string }) {
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [problem, setProblem] = useState('');
  if (!asking) {
    return (
      <Button look="quiet" onClick={() => setAsking(true)}>
        Delete
      </Button>
    );
  }
  return (
    <div className="grid justify-items-start gap-3">
      <p>This deletes the piece and its track for good.</p>
      <div className="flex gap-3">
        <Button
          onClick={() =>
            send('DELETE', `/api/sculptures/${id}`).then(
              () => {
                router.push('/studio');
                router.refresh();
              },
              (error) => setProblem(messageOf(error)),
            )
          }
        >
          Delete it
        </Button>
        <Button look="quiet" autoFocus onClick={() => setAsking(false)}>
          Keep it
        </Button>
      </div>
      <Problem>{problem}</Problem>
    </div>
  );
}
