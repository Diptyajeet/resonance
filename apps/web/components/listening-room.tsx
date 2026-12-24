'use client';

import { formatTime } from '@resonance/shared';
import type { Person } from '@resonance/shared/room';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { messageOf, send } from '@/lib/api';
import { describe, madeOf } from '@/lib/describe';
import { RoomConnection, type Snapshot, type Status } from '@/lib/together/connection';
import { RoomPlayer } from '@/lib/together/room-player';
import type { Work } from '@/lib/works';
import { ChoosePiece } from './choose-piece';
import { QualityMenu } from './quality-menu';
import { SiteHeader } from './site-header';
import { Stage } from './stage';
import { PlayButton, Scrubber, usePlayerState } from './transport';
import { Button, Problem } from './ui';

type Shown = Work & { by: string | null };

const OUTSIDE: Snapshot = { status: 'outside', room: null, me: null, failures: 0 };
const GUEST = 'Guest';
const nothing = () => () => {};

const ENDED: Partial<Record<Status, string>> = {
  full: 'The room is full. Thirty people are listening already.',
  elsewhere: 'You are in this room in other tabs, so this one was closed.',
  gone: 'This room is over.',
};

/** Listening together. Before coming in it is quiet, and the room does not know of the visitor. */
export function ListeningRoom(props: {
  id: string;
  owner: string;
  first: Shown | null;
  /** The name others will see. Null for visitors without an account. */
  name: string | null;
}) {
  const { id, owner, first, name } = props;
  const [connection, setConnection] = useState<RoomConnection>();
  const { status, room, me, failures } = useSyncExternalStore(
    connection?.subscribe ?? nothing,
    connection?.getSnapshot ?? (() => OUTSIDE),
    () => OUTSIDE,
  );
  const people = useMemo(() => (room ? withNumbers(room.people) : undefined), [room]);
  const inside = !!room;
  const piece = room ? (room.playback.piece?.id ?? null) : (first?.slug ?? null);
  const [work, problem] = useWork(first, piece);
  const player = useRoomPlayer(inside ? connection : undefined, work);
  const names = useRef(new Map<string, HTMLElement>());
  const leads = inside && room.host === me;
  const news = useNews(people, room?.host, me);

  useEffect(() => () => connection?.dispose(), [connection]);

  const pieces = useMemo(() => (work ? [work] : []), [work]);

  const comeIn = () => {
    const created = new RoomConnection(id);
    setConnection(created);
    created.enter();
  };

  return (
    <main
      data-room={status}
      className="relative flex min-h-dvh flex-col overflow-hidden text-[13px]"
    >
      {work && (
        <div className="absolute inset-0">
          <Suspense fallback={null}>
            <Stage
              still={work.still}
              pieces={pieces}
              label={describe(work.title, work.family, work.material)}
              player={player}
              company={connection}
              names={names}
            />
          </Suspense>
        </div>
      )}
      {connection && room && people && (
        <Names people={people} me={me} connection={connection} names={names} />
      )}
      <SiteHeader over />

      {connection && room && people && (
        <People people={people} host={room.host} me={me} connection={connection} news={news} />
      )}

      <section
        aria-label="The room"
        className="pointer-events-none relative mt-auto grid gap-5 px-5 pb-5 md:px-10 md:pb-8 *:pointer-events-auto"
      >
        <div className="flex items-end justify-between gap-6">
          <div>
            <h1 className="text-[22px] leading-tight font-medium">
              {inside ? (work?.title ?? 'Nothing is playing') : `${owner}'s listening room`}
            </h1>
            {work && (
              <p className="mt-1 text-quiet">
                {!inside && <span className="block text-text">{work.title}</span>}
                {madeOf(work.family, work.material)}
                {work.by && <span className="block">Grown by {work.by}</span>}
              </p>
            )}
            {problem && <p className="mt-1 text-quiet">{problem}</p>}
            {inside && !work && !problem && !piece && (
              <p className="mt-1 text-quiet">
                {leads ? 'Choose a piece for everyone.' : 'The host has not chosen a piece yet.'}
              </p>
            )}
          </div>
          {work && inside && (
            <div className="hidden md:block">
              <QualityMenu />
            </div>
          )}
        </div>

        {!inside && <Lobby status={status} failures={failures} name={name} onEnter={comeIn} />}
        {connection && inside && (
          <>
            {status === 'lost' && (
              <p role="status">The connection was lost. The music goes on while we reconnect.</p>
            )}
            {work && player && (
              <Transport player={player} work={work} leads={leads} connection={connection} />
            )}
            <div className="flex flex-wrap items-center gap-3">
              <PulseButton connection={connection} />
              {leads && (
                <ChoosePiece
                  connection={connection}
                  label={piece ? 'Change the piece' : 'Choose a piece'}
                />
              )}
              <CopyLink />
              <Button
                look="quiet"
                onClick={() => {
                  connection.leave();
                  setConnection(undefined);
                }}
              >
                Leave
              </Button>
            </div>
          </>
        )}
      </section>
    </main>
  );
}

/** What to show for a piece of the room. Asked as a stranger would, as for everyone there. */
function useWork(first: Shown | null, id: string | null): [Shown | null, string] {
  const [known, setKnown] = useState<{ id: string; work: Shown | null; problem: string }>();
  useEffect(() => {
    if (!id || id === first?.slug) return;
    let current = true;
    send<Shown>('GET', `/api/sculptures/${encodeURIComponent(id)}/work`).then(
      (work) => current && setKnown({ id, work, problem: '' }),
      (error: unknown) => current && setKnown({ id, work: null, problem: messageOf(error) }),
    );
    return () => {
      current = false;
    };
  }, [id, first]);
  if (!id) return [null, ''];
  if (id === first?.slug) return [first, ''];
  // Until the new one is there, the old one stays in view.
  return [known?.work ?? (known ? null : first), known?.id === id ? known.problem : ''];
}

function useRoomPlayer(connection: RoomConnection | undefined, work: Shown | null) {
  const [player, setPlayer] = useState<RoomPlayer>();
  const measure = useSearchParams().has('measure');
  const { audio, duration, slug } = work ?? {};
  useEffect(() => {
    if (!connection || !audio || !duration || !slug) return;
    const created = new RoomPlayer(audio, duration, slug, connection);
    setPlayer(created);
    // Read by scripts/bench-rooms.mjs.
    if (measure) Object.assign(window, { roomPlayer: created });
    return () => {
      created.dispose();
      setPlayer(undefined);
    };
  }, [connection, audio, duration, slug, measure]);
  return player;
}

/** Several guests get numbers, or nobody could tell which one is meant. */
function withNumbers(people: Person[]): Person[] {
  const guests = people.filter(({ name }) => name === GUEST);
  if (guests.length < 2) return people;
  return people.map((person) =>
    person.name === GUEST ? { ...person, name: `${GUEST} ${guests.indexOf(person) + 1}` } : person,
  );
}

const nameOf = (person: Person | undefined, me: string | null) =>
  !person ? 'Someone' : person.who === me ? 'You' : person.name;

/** One line about who came, went or took over, for a few seconds. */
function useNews(people: Person[] | undefined, host: string | null | undefined, me: string | null) {
  const [news, setNews] = useState('');
  const last = useRef<{ people: Person[]; host: string | null }>(undefined);
  useEffect(() => {
    if (!people || host === undefined) {
      last.current = undefined;
      return;
    }
    const before = last.current;
    last.current = { people, host };
    if (!before) return;
    const missing = (from: Person[], others: Person[]) =>
      from.filter(({ who }) => !others.some((other) => other.who === who));
    const lines = [
      ...missing(people, before.people).map((person) => `${person.name} came in.`),
      ...missing(before.people, people).map((person) => `${person.name} left.`),
    ];
    if (host && host !== before.host) {
      const now = people.find(({ who }) => who === host);
      lines.push(host === me ? 'You have control now.' : `${nameOf(now, me)} has control now.`);
    }
    if (lines.length) setNews(lines.join(' '));
  }, [people, host, me]);
  useEffect(() => {
    if (!news) return;
    const timer = setTimeout(() => setNews(''), 6000);
    return () => clearTimeout(timer);
  }, [news]);
  return news;
}

function Lobby(props: {
  status: Status;
  failures: number;
  name: string | null;
  onEnter: () => void;
}) {
  const { status, failures, name, onEnter } = props;
  const entering = status === 'connecting';
  const ended = ENDED[status];
  return (
    <div className="grid max-w-[46ch] justify-items-start gap-4">
      {ended ? (
        <p role="alert">{ended}</p>
      ) : (
        <p>Everyone in this room hears the same moment. The sound starts when you come in.</p>
      )}
      {status === 'gone' ? (
        <Link href="/gallery" className="underline underline-offset-4">
          Go to the gallery
        </Link>
      ) : (
        <Button onClick={onEnter} disabled={entering}>
          {entering ? 'Coming in' : ended ? 'Try again' : 'Come in'}
        </Button>
      )}
      {entering && failures > 2 && (
        <p role="status">The room cannot be reached right now. We keep trying.</p>
      )}
      <p className="text-quiet">
        {name
          ? `Others in the room see your name, ${name}.`
          : 'You come in as a guest, so the others see no name.'}
      </p>
    </div>
  );
}

function Transport(props: {
  player: RoomPlayer;
  work: Shown;
  leads: boolean;
  connection: RoomConnection;
}) {
  const { player, work, leads } = props;
  const state = usePlayerState(player);
  if (state === 'error') {
    return (
      <div className="grid justify-items-start gap-3">
        <Problem>Your browser did not play the sound. The others can still hear it.</Problem>
        <Button onClick={() => player.retry()}>Turn the sound on</Button>
      </div>
    );
  }
  return (
    <div className="flex min-h-12 items-center gap-4">
      {leads ? (
        <>
          <PlayButton player={player} title={work.title} />
          <Scrubber player={player} cuts={work.cuts} />
        </>
      ) : (
        <Following player={player} />
      )}
    </div>
  );
}

/** Where the music is, for those who listen. */
function Following({ player }: { player: RoomPlayer }) {
  const clock = useRef<HTMLSpanElement>(null);
  const bar = useRef<HTMLProgressElement>(null);
  const state = usePlayerState(player);
  useEffect(() => {
    const draw = () => {
      const time = player.time();
      bar.current!.value = time;
      const text = formatTime(time);
      if (clock.current!.textContent !== text) clock.current!.textContent = text;
    };
    draw();
    const timer = setInterval(draw, 200);
    return () => clearInterval(timer);
  }, [player]);
  return (
    <div className="flex min-w-0 flex-1 items-center gap-3">
      <span className="w-14 shrink-0">{state === 'paused' ? 'Paused' : 'Playing'}</span>
      <span ref={clock} className="w-9 text-right">
        0:00
      </span>
      <progress
        ref={bar}
        max={player.duration}
        aria-label="Position in the track"
        className="bar steady min-w-0 flex-1"
      />
      <span className="w-9 text-quiet">{formatTime(player.duration)}</span>
    </div>
  );
}

const usePulse = (connection: RoomConnection, who: string) =>
  useSyncExternalStore(
    connection.subscribe,
    () => connection.pulses.get(who) ?? 0,
    () => 0,
  );

/** The equal of the lights: everyone by name, in order of arrival. */
function People(props: {
  people: Person[];
  host: string | null;
  me: string | null;
  connection: RoomConnection;
  news: string;
}) {
  const { people, host, me, connection, news } = props;
  return (
    <section
      aria-labelledby="people"
      className="pointer-events-none relative mx-5 mt-18 md:absolute md:top-24 md:right-10 md:mx-0 md:mt-0 md:w-60"
    >
      <h2 id="people" className="font-medium">
        Here now <span className="text-quiet">{people.length}</span>
      </h2>
      <ul className="pointer-events-auto mt-2 grid max-h-[18dvh] gap-0.5 overflow-y-auto mask-[linear-gradient(#000_80%,transparent)] pb-5 md:mask-none md:pb-0 md:max-h-[46dvh]">
        {people.map((person) => (
          <li key={person.who} className="flex min-h-7 items-center gap-2.5">
            <Dot connection={connection} who={person.who} />
            <span className="min-w-0 truncate">{nameOf(person, me)}</span>{' '}
            {person.who === host && <span className="shrink-0 text-quiet">in control</span>}
            {host === me && person.who !== me && (
              <button
                type="button"
                onClick={() => connection.say({ t: 'give', who: person.who })}
                className="ml-auto shrink-0 cursor-pointer py-1 text-quiet underline-offset-4 hover:underline md:ml-0"
              >
                Give control<span className="sr-only"> to {person.name}</span>
              </button>
            )}
          </li>
        ))}
      </ul>
      <p role="status" className="mt-2 min-h-5 text-quiet">
        {news}
      </p>
    </section>
  );
}

function Dot({ connection, who }: { connection: RoomConnection; who: string }) {
  const pulse = usePulse(connection, who);
  return (
    <span aria-hidden className="grid size-3 shrink-0 place-items-center">
      {/* A new key starts the movement again. */}
      <span key={pulse} className={`size-1.5 rounded-full bg-[#ffe2bd] ${pulse ? 'pulse' : ''}`} />
    </span>
  );
}

/** Names beside the lights, while someone arrives or sends a pulse. The list says the same. */
function Names(props: {
  people: Person[];
  me: string | null;
  connection: RoomConnection;
  names: React.RefObject<Map<string, HTMLElement>>;
}) {
  const { people, me, connection, names } = props;
  return people.map((person) => (
    <Name key={person.who} who={person.who} connection={connection} names={names}>
      {nameOf(person, me)}
    </Name>
  ));
}

function Name(props: {
  who: string;
  connection: RoomConnection;
  names: React.RefObject<Map<string, HTMLElement>>;
  children: ReactNode;
}) {
  const { who, connection, names, children } = props;
  const pulse = usePulse(connection, who);
  const [seen, setSeen] = useState(true);
  useEffect(() => {
    setSeen(true);
    const timer = setTimeout(() => setSeen(false), 2600);
    return () => clearTimeout(timer);
  }, [pulse]);
  const keep = useCallback(
    (element: HTMLElement | null) => {
      const all = names.current;
      if (element) all.set(who, element);
      return () => void all.delete(who);
    },
    [names, who],
  );
  return (
    <span ref={keep} aria-hidden className="marker pointer-events-none absolute top-0 left-0">
      <span
        className={`absolute top-3.5 -translate-x-1/2 text-[11px] whitespace-nowrap [text-shadow:0_0_4px_#000,0_0_8px_#000] transition-opacity duration-500 ${seen ? 'opacity-100' : 'opacity-0'}`}
      >
        {children}
      </span>
    </span>
  );
}

function PulseButton({ connection }: { connection: RoomConnection }) {
  return (
    <Button look="quiet" onClick={() => connection.say({ t: 'pulse' })}>
      Send a pulse
    </Button>
  );
}

function CopyLink() {
  const [note, setNote] = useState('');
  useEffect(() => {
    if (!note) return;
    const timer = setTimeout(() => setNote(''), 4000);
    return () => clearTimeout(timer);
  }, [note]);
  return (
    <>
      <Button
        look="quiet"
        onClick={() => {
          const address = `${location.origin}${location.pathname}`;
          navigator.clipboard.writeText(address).then(
            () => setNote('Link copied'),
            () => setNote(address),
          );
        }}
      >
        Copy the link
      </Button>
      <span role="status" className="text-quiet select-all empty:hidden">
        {note}
      </span>
    </>
  );
}
