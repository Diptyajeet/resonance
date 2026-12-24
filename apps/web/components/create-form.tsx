'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { formatTime } from '@resonance/shared';
import { messageOf } from '@/lib/api';
import { MOST_RECORD_SECONDS, toWav } from '@/lib/record';
import { upload } from '@/lib/upload';
import { Button, Problem } from './ui';

const TYPES = '.mp3,.wav,.flac,.ogg,.oga,.opus,.m4a,.mp4,audio/*';
const MOST_BYTES = 40 * 1024 * 1024;

export function CreateForm() {
  const router = useRouter();
  const [file, setFile] = useState<File>();
  const [owns, setOwns] = useState(false);
  const [over, setOver] = useState(false);
  const [problem, setProblem] = useState('');
  const [sending, setSending] = useState<{ share: number; waiting: boolean }>();
  const stop = useRef<AbortController>(null);
  const picker = useRef<HTMLInputElement>(null);
  useEffect(() => () => stop.current?.abort(), []);

  function pick(chosen: File | undefined) {
    if (!chosen) return;
    const tooLarge = chosen.size > MOST_BYTES;
    setProblem(tooLarge ? 'The file is larger than 40 MB.' : '');
    setFile(tooLarge ? undefined : chosen);
  }

  async function start() {
    if (!file) return;
    setProblem('');
    setSending({ share: 0, waiting: false });
    const control = new AbortController();
    stop.current = control;
    try {
      const id = await upload(
        file,
        (share, waiting) => setSending({ share, waiting }),
        control.signal,
      );
      router.push(`/studio/${id}`);
    } catch (error) {
      setSending(undefined);
      if (!control.signal.aborted) setProblem(messageOf(error));
    }
  }

  if (sending && file) {
    const percent = Math.round(sending.share * 100);
    return (
      <div className="grid gap-4">
        <p>{file.name}</p>
        <progress value={percent} max={100} aria-label="Upload" className="bar" />
        <p role="status" className="text-quiet">
          {sending.waiting
            ? 'The connection dropped. The upload goes on when it is back.'
            : percent < 100
              ? `${percent}% sent`
              : 'Checking the file'}
        </p>
        <Button look="quiet" className="justify-self-start" onClick={() => stop.current?.abort()}>
          Cancel
        </Button>
      </div>
    );
  }

  return (
    <div className="grid gap-6">
      <div
        onDragOver={(event) => {
          event.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(event) => {
          event.preventDefault();
          setOver(false);
          pick(event.dataTransfer.files[0]);
        }}
        className={`grid justify-items-start gap-4 rounded-sm border border-dashed p-5 ${over ? 'border-text' : 'border-[#6d6a63]'}`}
      >
        <p role="status">{file ? file.name : 'Drop a track here, or choose one.'}</p>
        <div className="flex flex-wrap gap-3">
          <Button look="quiet" onClick={() => picker.current?.click()}>
            {file ? 'Choose another' : 'Choose a file'}
          </Button>
          <Recorder onDone={pick} onProblem={setProblem} />
        </div>
        <input
          ref={picker}
          type="file"
          accept={TYPES}
          aria-label="Track"
          tabIndex={-1}
          className="sr-only"
          onChange={(event) => pick(event.target.files?.[0])}
        />
        <p className="text-quiet">MP3, WAV, FLAC, OGG or M4A. Up to 10 minutes and 40 MB.</p>
      </div>
      <label className="flex cursor-pointer gap-3">
        <input
          type="checkbox"
          checked={owns}
          onChange={(event) => setOwns(event.target.checked)}
          className="mt-0.5 size-4 shrink-0 accent-text"
        />
        <span>
          I made this track, or I have permission to use it here.
          <span className="block text-quiet">
            Buying or streaming a song is not permission.{' '}
            <Link href="/takedown" className="underline underline-offset-4">
              What happens to copied music
            </Link>
          </span>
        </span>
      </label>
      <Problem>{problem}</Problem>
      <Button disabled={!file || !owns} onClick={start} className="justify-self-start">
        Grow a sculpture
      </Button>
    </div>
  );
}

function Recorder({
  onDone,
  onProblem,
}: {
  onDone: (file: File) => void;
  onProblem: (message: string) => void;
}) {
  const [seconds, setSeconds] = useState<number>();
  const recorder = useRef<MediaRecorder>(null);

  useEffect(() => {
    if (seconds === undefined) return;
    const timer = setTimeout(() => {
      if (seconds + 1 >= MOST_RECORD_SECONDS) recorder.current?.stop();
      else setSeconds(seconds + 1);
    }, 1000);
    return () => clearTimeout(timer);
  }, [seconds]);
  useEffect(
    () => () => {
      const { current } = recorder;
      if (!current) return;
      current.onstop = null;
      current.stream.getTracks().forEach((track) => track.stop());
    },
    [],
  );

  async function begin() {
    onProblem('');
    try {
      // These help speech and damage music.
      const plain = { echoCancellation: false, noiseSuppression: false, autoGainControl: false };
      const stream = await navigator.mediaDevices.getUserMedia({ audio: plain });
      const created = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      created.ondataavailable = ({ data }) => chunks.push(data);
      created.onstop = () => {
        stream.getTracks().forEach((track) => track.stop());
        setSeconds(undefined);
        toWav(new Blob(chunks)).then(onDone, () => onProblem('The recording could not be read.'));
      };
      created.start();
      recorder.current = created;
      setSeconds(0);
    } catch {
      onProblem('The microphone is not available. Allow it in your browser, or choose a file.');
    }
  }

  return seconds === undefined ? (
    <Button look="quiet" onClick={begin}>
      Record
    </Button>
  ) : (
    <Button look="quiet" onClick={() => recorder.current?.stop()}>
      Stop at {formatTime(seconds)}
    </Button>
  );
}
