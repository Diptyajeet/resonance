import { formatTime, PRODUCT_NAME } from '@resonance/shared';
import Link from 'next/link';
import { Suspense } from 'react';
import { Stage } from '@/components/stage';
import { peakMoment, SEEDS } from '@/lib/seeds';

const { title, analysis } = SEEDS.undertow;
const moment = peakMoment(analysis);

export default function Page() {
  const { rhythm, harmony, source } = analysis;
  const facts = [
    ['Tempo', `${rhythm.tempo} BPM`],
    ['Key', harmony.key.label],
    ['Shown at', `${formatTime(moment * source.duration)} of ${formatTime(source.duration)}`],
  ];
  return (
    <main className="relative h-dvh min-h-[560px] overflow-hidden">
      <Suspense fallback={null}>
        <Stage
          still="undertow"
          pieces={[{ slug: 'undertow', moment }]}
          label={`${title}: a coiled glass ribbon, widest where the chorus is loudest.`}
        />
      </Suspense>
      <header className="absolute inset-x-6 top-6 flex justify-between text-[13px] md:inset-x-10 md:top-9">
        <span className="font-medium">{PRODUCT_NAME}</span>
        <Link href="/studies" className="text-quiet underline-offset-4 hover:underline">
          Three studies
        </Link>
      </header>
      <section className="absolute bottom-6 left-6 md:bottom-10 md:left-10">
        <h1 className="text-[22px] leading-tight font-medium">{title}</h1>
        <p className="mt-1 text-[13px] text-quiet">Glass, ribbon</p>
        <dl className="mt-5 grid grid-cols-[5.5rem_auto] gap-y-1 text-[13px]">
          {facts.map(([name, value]) => (
            <div key={name} className="contents">
              <dt className="text-quiet">{name}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      </section>
    </main>
  );
}
