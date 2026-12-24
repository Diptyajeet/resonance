import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { SculptureView } from '@/components/sculpture-view';
import { allWorks, findWork } from '@/lib/works';

interface Props {
  params: Promise<{ slug: string }>;
}

export const dynamicParams = false;

export const generateStaticParams = () => allWorks().map(({ slug }) => ({ slug }));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: findWork((await params).slug)?.title };
}

export default async function WorkPage({ params }: Props) {
  const { slug } = await params;
  const works = allWorks();
  const at = works.findIndex((work) => work.slug === slug);
  if (at < 0) notFound();
  const { slug: nextSlug, title } = works[(at + 1) % works.length]!;
  return <SculptureView key={slug} work={works[at]!} next={{ slug: nextSlug, title }} />;
}
