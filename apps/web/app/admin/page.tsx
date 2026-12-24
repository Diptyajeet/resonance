import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { AdminButtons } from '@/components/admin-buttons';
import { SiteHeader } from '@/components/site-header';
import { currentUser, isAdmin } from '@/server/auth';
import { getDb } from '@/server/db';
import { deadJobs, openReports, openTakedowns, storageUse, STRIKES } from '@/server/moderation';

export const metadata: Metadata = { title: 'Admin', robots: { index: false } };

const size = (bytes: number) =>
  bytes < 1e9 ? `${(bytes / 1e6).toFixed(1)} MB` : `${(bytes / 1e9).toFixed(2)} GB`;
const files = (total: number) => `${total} ${total === 1 ? 'file' : 'files'}`;

const day = (date: Date) => date.toISOString().slice(0, 10);

function List({ title, empty, children }: { title: string; empty: string; children: ReactNode[] }) {
  return (
    <section className="mt-12">
      <h2 className="text-[17px] font-medium">{title}</h2>
      {children.length === 0 ? (
        <p className="mt-3 text-quiet">{empty}</p>
      ) : (
        <ul className="mt-3 border-t border-line *:grid *:gap-3 *:border-b *:border-line *:py-5">
          {children}
        </ul>
      )}
    </section>
  );
}

export default async function Admin() {
  if (!isAdmin(await currentUser())) notFound();
  const db = await getDb();
  const [takedowns, reports, jobs, space] = await Promise.all([
    openTakedowns(db),
    openReports(db),
    deadJobs(db),
    storageUse(db),
  ]);
  return (
    <>
      <SiteHeader />
      <main className="mx-auto max-w-[720px] px-5 pt-14 pb-24 text-[13px] leading-relaxed">
        <h1 className="text-[22px] font-medium">Admin</h1>
        <List title="Takedown requests" empty="No open requests.">
          {takedowns.map((request) => (
            <li key={request.id}>
              <p>
                {request.sculptureId ? (
                  <Link
                    href={`/s/${request.sculptureId}`}
                    className="font-medium underline underline-offset-4"
                  >
                    {request.title}
                  </Link>
                ) : (
                  <span className="break-all">No piece found for “{request.link}”</span>
                )}
                {request.owner && ` by ${request.owner}, ${request.strikes} of ${STRIKES} strikes`}
              </p>
              <p className="whitespace-pre-line">{request.work}</p>
              <p className="text-quiet">
                {request.name}, {request.email}, {day(request.createdAt)}
              </p>
              <AdminButtons
                path={`takedown/${request.id}`}
                actions={[
                  ['accept', 'Remove the piece'],
                  ['refuse', 'Refuse'],
                ]}
              />
            </li>
          ))}
        </List>
        <List title="Reports" empty="No open reports.">
          {reports.map((report) => (
            <li key={report.id}>
              <p>
                <Link
                  href={`/s/${report.sculptureId}`}
                  className="font-medium underline underline-offset-4"
                >
                  {report.title}
                </Link>
                , {report.reason}, {day(report.createdAt)}
              </p>
              {report.comment && (
                <blockquote className="border-l border-line pl-3 whitespace-pre-line">
                  {report.comment}
                </blockquote>
              )}
              {report.details && <p className="whitespace-pre-line">{report.details}</p>}
              <AdminButtons
                path={`report/${report.id}`}
                actions={
                  report.comment
                    ? [
                        ['remove', 'Delete the comment'],
                        ['close', 'Close'],
                      ]
                    : [['close', 'Close']]
                }
              />
            </li>
          ))}
        </List>
        <List title="Jobs that gave up" empty="None.">
          {jobs.map((job) => (
            <li key={job.id}>
              <p className="font-medium">{job.fileName}</p>
              <p>
                {job.error} <span className="text-quiet">{day(job.createdAt)}</span>
              </p>
              <AdminButtons path={`job/${job.id}`} actions={[['retry', 'Try again']]} />
            </li>
          ))}
        </List>
        <section className="mt-12">
          <h2 className="text-[17px] font-medium">Storage</h2>
          <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-8 gap-y-1 border-y border-line py-5 tabular-nums">
            <dt className="text-quiet">Tracks</dt>
            <dd>
              {size(space.sounds.bytes)} in {files(space.sounds.files)}
            </dd>
            <dt className="text-quiet">Pictures and gallery forms</dt>
            <dd>
              {size(space.pictures.bytes)} for {space.pictures.files}{' '}
              {space.pictures.files === 1 ? 'piece' : 'pieces'}, in the database
            </dd>
            <dt className="text-quiet">Unfinished uploads</dt>
            <dd>{space.waiting}</dd>
          </dl>
          {space.people.length > 0 && (
            <>
              <h3 className="mt-6 font-medium">Who uses the most</h3>
              <ol className="mt-2 grid gap-1 tabular-nums">
                {space.people.map((person) => (
                  <li key={person.id}>
                    <Link
                      href={`/u/${person.id}`}
                      className="inline-block py-1 underline underline-offset-4"
                    >
                      {person.name}
                    </Link>
                    , {size(person.bytes)} in {files(person.files)}
                  </li>
                ))}
              </ol>
            </>
          )}
        </section>
      </main>
    </>
  );
}
