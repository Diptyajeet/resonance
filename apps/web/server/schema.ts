import type { Analysis } from '@resonance/shared';
import {
  bigint,
  boolean,
  customType,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  real,
  text,
  timestamp,
  uniqueIndex,
  vector,
} from 'drizzle-orm/pg-core';

/** Numbers in a fingerprint. The audio service decides what they mean. */
export const FINGERPRINT = 40;

const bytes = customType<{ data: Uint8Array }>({
  dataType: () => 'bytea',
  // Postgres drivers want a Buffer. PGlite takes one as well.
  toDriver: (value) => Buffer.from(value),
});

const time = (name: string) => timestamp(name, { withTimezone: true });
const created = () => time('created_at').notNull().defaultNow();
const updated = () => time('updated_at').notNull().defaultNow();

// Better Auth reads and writes the next five tables, and chooses their column names.

export const user = pgTable('user', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  emailVerified: boolean('email_verified').notNull().default(false),
  image: text('image'),
  createdAt: created(),
  updatedAt: updated(),
  /** Accepted takedowns. Three close the account to new work and hide its sculptures. */
  strikes: integer('strikes').notNull().default(0),
  suspendedAt: time('suspended_at'),
});

const owner = () =>
  text('owner_id')
    .notNull()
    .references(() => user.id, { onDelete: 'cascade' });
const userId = () =>
  text('user_id')
    .notNull()
    .references(() => user.id, { onDelete: 'cascade' });

export const session = pgTable(
  'session',
  {
    id: text('id').primaryKey(),
    expiresAt: time('expires_at').notNull(),
    token: text('token').notNull().unique(),
    ipAddress: text('ip_address'),
    userAgent: text('user_agent'),
    userId: userId(),
    createdAt: created(),
    updatedAt: updated(),
  },
  (t) => [index('session_user').on(t.userId)],
);

export const account = pgTable(
  'account',
  {
    id: text('id').primaryKey(),
    accountId: text('account_id').notNull(),
    providerId: text('provider_id').notNull(),
    userId: userId(),
    accessToken: text('access_token'),
    refreshToken: text('refresh_token'),
    idToken: text('id_token'),
    accessTokenExpiresAt: time('access_token_expires_at'),
    refreshTokenExpiresAt: time('refresh_token_expires_at'),
    scope: text('scope'),
    password: text('password'),
    createdAt: created(),
    updatedAt: updated(),
  },
  (t) => [index('account_user').on(t.userId)],
);

export const verification = pgTable(
  'verification',
  {
    id: text('id').primaryKey(),
    identifier: text('identifier').notNull(),
    value: text('value').notNull(),
    expiresAt: time('expires_at').notNull(),
    createdAt: created(),
    updatedAt: updated(),
  },
  (t) => [index('verification_identifier').on(t.identifier)],
);

export const rateLimit = pgTable('rate_limit', {
  id: text('id').primaryKey(),
  key: text('key').notNull().unique(),
  count: integer('count').notNull(),
  lastRequest: bigint('last_request', { mode: 'number' }).notNull(),
});

/** Our own limits, for everything that is not signing in. */
export const throttle = pgTable('throttle', {
  key: text('key').primaryKey(),
  count: integer('count').notNull(),
  resetsAt: time('resets_at').notNull(),
});

/** A sound file that someone confirmed they may use. */
export const track = pgTable(
  'track',
  {
    id: text('id').primaryKey(),
    ownerId: owner(),
    fileName: text('file_name').notNull(),
    storageKey: text('storage_key').notNull().unique(),
    bytes: integer('bytes').notNull(),
    /** Set from the first bytes of the file, never from its name. */
    type: text('type'),
    rightsConfirmedAt: time('rights_confirmed_at').notNull(),
    createdAt: created(),
  },
  (t) => [index('track_owner').on(t.ownerId, t.createdAt)],
);

/** An upload that has not finished. The row disappears when it does. */
export const upload = pgTable('upload', {
  trackId: text('track_id')
    .primaryKey()
    .references(() => track.id, { onDelete: 'cascade' }),
  storageId: text('storage_id').notNull(),
  createdAt: created(),
});

export const analysis = pgTable(
  'analysis',
  {
    id: text('id').primaryKey(),
    ownerId: owner(),
    sha256: text('sha256').notNull(),
    version: integer('version').notNull(),
    data: jsonb('data').$type<Analysis>().notNull(),
    createdAt: created(),
  },
  // One person's copy of one file is measured once for each version.
  (t) => [uniqueIndex('analysis_file').on(t.ownerId, t.sha256, t.version)],
);

export const VISIBILITIES = ['private', 'unlisted', 'public'] as const;
export const MATERIALS = ['glass', 'metal', 'stone', 'ink'] as const;
export const FAMILIES = ['ribbon', 'bloom', 'monolith', 'swarm'] as const;

export const sculpture = pgTable(
  'sculpture',
  {
    id: text('id').primaryKey(),
    ownerId: owner(),
    trackId: text('track_id')
      .notNull()
      .references(() => track.id, { onDelete: 'cascade' }),
    /** Empty until the track has been measured. */
    analysisId: text('analysis_id').references(() => analysis.id),
    title: text('title').notNull(),
    family: text('family', { enum: FAMILIES }),
    material: text('material', { enum: MATERIALS }),
    visibility: text('visibility', { enum: VISIBILITIES }).notNull().default('private'),
    /** Set by an accepted takedown. The owner sees why; nobody else sees the piece. */
    removedAt: time('removed_at'),
    /** Times someone else pressed play, at most once an hour for each visitor. */
    plays: integer('plays').notNull().default(0),
    /** Copied from the analysis, for comparing pieces. */
    fingerprint: vector('fingerprint', { dimensions: FINGERPRINT }),
    /** Where it stands in the gallery. Only public pieces have a place. */
    x: real('x'),
    y: real('y'),
    /** Where it was first placed. It never stands far from here. */
    homeX: real('home_x'),
    homeY: real('home_y'),
    createdAt: created(),
    updatedAt: updated(),
  },
  (t) => [
    index('sculpture_owner').on(t.ownerId, t.createdAt),
    index('sculpture_public').on(t.visibility, t.createdAt),
    index('sculpture_place').on(t.x, t.y),
  ],
);

export const JOB_STATES = ['queued', 'running', 'done', 'failed', 'dead'] as const;

/** One track waiting to be measured. "failed" is the file's fault, "dead" is ours. */
export const job = pgTable(
  'job',
  {
    id: text('id').primaryKey(),
    ownerId: owner(),
    trackId: text('track_id')
      .notNull()
      .references(() => track.id, { onDelete: 'cascade' }),
    state: text('state', { enum: JOB_STATES }).notNull().default('queued'),
    attempts: integer('attempts').notNull().default(0),
    /** The attempt that holds the lease. Reports from any other attempt are refused. */
    attemptId: text('attempt_id'),
    leaseUntil: time('lease_until'),
    /** Not before this time. Moves further away after each failure. */
    runAt: time('run_at').notNull().defaultNow(),
    startedAt: time('started_at'),
    stage: text('stage'),
    progress: real('progress').notNull().default(0),
    facts: jsonb('facts').$type<{ tempo?: string; key?: string }>().notNull().default({}),
    /** Worded for the owner when "failed", for an admin when "dead". */
    error: text('error'),
    createdAt: created(),
  },
  (t) => [
    index('job_waiting').on(t.state, t.runAt),
    index('job_owner').on(t.ownerId, t.startedAt),
    index('job_track').on(t.trackId),
  ],
);

export const jobAttempt = pgTable(
  'job_attempt',
  {
    id: text('id').primaryKey(),
    jobId: text('job_id')
      .notNull()
      .references(() => job.id, { onDelete: 'cascade' }),
    worker: text('worker').notNull(),
    startedAt: time('started_at').notNull().defaultNow(),
    endedAt: time('ended_at'),
    outcome: text('outcome', { enum: ['done', 'failed', 'retry', 'lost'] }),
    error: text('error'),
  },
  (t) => [index('attempt_job').on(t.jobId)],
);

const pieceId = () =>
  text('sculpture_id')
    .notNull()
    .references(() => sculpture.id, { onDelete: 'cascade' });

/** What a piece looks like, made once and kept until its family or material changes. */
export const look = pgTable('look', {
  sculptureId: pieceId().primaryKey(),
  family: text('family', { enum: FAMILIES }).notNull(),
  /** The packed form for the gallery. See packages/form/src/distant.ts. */
  form: bytes('form').notNull(),
  /** Which material the picture shows. */
  material: text('material', { enum: MATERIALS }),
  still: bytes('still'),
});

export const like = pgTable(
  'like',
  { userId: userId(), sculptureId: pieceId(), createdAt: created() },
  (t) => [
    primaryKey({ columns: [t.userId, t.sculptureId] }),
    index('like_sculpture').on(t.sculptureId),
  ],
);

export const follow = pgTable(
  'follow',
  {
    userId: userId(),
    /** The person being followed. */
    personId: text('person_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    createdAt: created(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.personId] }), index('follow_person').on(t.personId)],
);

/** Said about one moment of a track. */
export const comment = pgTable(
  'comment',
  {
    id: text('id').primaryKey(),
    sculptureId: pieceId(),
    userId: userId(),
    /** Seconds from the start. */
    moment: real('moment').notNull(),
    text: text('text').notNull(),
    createdAt: created(),
  },
  (t) => [index('comment_sculpture').on(t.sculptureId, t.moment)],
);

export const collection = pgTable(
  'collection',
  {
    id: text('id').primaryKey(),
    ownerId: owner(),
    title: text('title').notNull(),
    open: boolean('open').notNull().default(true),
    createdAt: created(),
  },
  (t) => [index('collection_owner').on(t.ownerId, t.createdAt)],
);

export const collectionItem = pgTable(
  'collection_item',
  {
    collectionId: text('collection_id')
      .notNull()
      .references(() => collection.id, { onDelete: 'cascade' }),
    sculptureId: pieceId(),
    createdAt: created(),
  },
  (t) => [primaryKey({ columns: [t.collectionId, t.sculptureId] })],
);

export const NEWS = ['ready', 'published', 'like', 'follow', 'comment'] as const;

export const notification = pgTable(
  'notification',
  {
    id: text('id').primaryKey(),
    userId: userId(),
    /** Who did it. */
    actorId: text('actor_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    kind: text('kind', { enum: NEWS }).notNull(),
    sculptureId: text('sculpture_id').references(() => sculpture.id, { onDelete: 'cascade' }),
    createdAt: created(),
    seenAt: time('seen_at'),
  },
  (t) => [index('notification_user').on(t.userId, t.createdAt)],
);

/** A listening room. What happens in it is known only to the room service. */
export const room = pgTable(
  'room',
  { id: text('id').primaryKey(), ownerId: owner(), createdAt: created() },
  (t) => [index('room_owner').on(t.ownerId)],
);

/** Pieces that a room was given, so that they can be taken back. */
export const roomPiece = pgTable(
  'room_piece',
  {
    roomId: text('room_id')
      .notNull()
      .references(() => room.id, { onDelete: 'cascade' }),
    /** Without a reference: the row has to outlive the piece until the room knows. */
    sculptureId: text('sculpture_id').notNull(),
    createdAt: created(),
  },
  (t) => [
    primaryKey({ columns: [t.roomId, t.sculptureId] }),
    index('room_piece_sculpture').on(t.sculptureId),
  ],
);

export const REPORT_REASONS = ['copyright', 'offensive', 'spam', 'other'] as const;

export const report = pgTable('report', {
  id: text('id').primaryKey(),
  sculptureId: text('sculpture_id')
    .notNull()
    .references(() => sculpture.id, { onDelete: 'cascade' }),
  reason: text('reason', { enum: REPORT_REASONS }).notNull(),
  details: text('details').notNull(),
  /** Set when the report is about a comment on the piece. */
  commentId: text('comment_id').references(() => comment.id, { onDelete: 'cascade' }),
  createdAt: created(),
  closedAt: time('closed_at'),
});

export const takedown = pgTable('takedown', {
  id: text('id').primaryKey(),
  /** Kept when the piece is deleted, so the record of the request survives. */
  sculptureId: text('sculpture_id').references(() => sculpture.id, { onDelete: 'set null' }),
  link: text('link').notNull(),
  name: text('name').notNull(),
  email: text('email').notNull(),
  work: text('work').notNull(),
  createdAt: created(),
  decision: text('decision', { enum: ['accepted', 'refused'] }),
  decidedAt: time('decided_at'),
});
