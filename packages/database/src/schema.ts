import { sql } from 'drizzle-orm'
import {
  pgTable,
  uuid,
  text,
  integer,
  boolean,
  jsonb,
  timestamp,
  primaryKey,
  foreignKey,
  index,
  unique,
  check,
  pgEnum,
} from 'drizzle-orm/pg-core'
const id = () => uuid('id').defaultRandom().primaryKey()
const created = () => timestamp('created_at', { withTimezone: true }).defaultNow().notNull()
const ref = () => text('match_id').notNull()
const cycle = () => ({ matchId: ref(), cycle: integer('cycle').notNull() })
const inningsKey = () => ({ ...cycle(), innings: integer('innings').notNull() })
const overKey = () => ({ ...inningsKey(), over: integer('over_no').notNull() })
export const roles = pgEnum('user_role', ['fan', 'admin'])
export const users = pgTable(
  'users',
  {
    id: id(),
    email: text().notNull().unique(),
    name: text().notNull(),
    avatar: text().notNull().default('ball'),
    passwordHash: text('password_hash').notNull(),
    role: roles().notNull().default('fan'),
    createdAt: created(),
  },
  (t) => [check('normalized_email', sql`${t.email}=lower(trim(${t.email}))`)],
)
const userId = () =>
  uuid('user_id')
    .notNull()
    .references(() => users.id)
export const sessions = pgTable(
  'sessions',
  {
    id: id(),
    userId: userId(),
    tokenHash: text('token_hash').unique().notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    createdAt: created(),
  },
  (t) => [index('sessions_user').on(t.userId)],
)
export const matches = pgTable('matches', {
  id: text().primaryKey(),
  title: text().notNull(),
  teamA: text('team_a').notNull(),
  teamB: text('team_b').notNull(),
  status: text().default('scheduled').notNull(),
  lastSeq: integer('last_seq').notNull().default(0),
  currentCycle: integer('current_cycle').default(1).notNull(),
  generation: integer().notNull().default(0),
  simulation: jsonb().notNull().default({}),
})
export const cycles = pgTable('cycles', { ...cycle(), createdAt: created() }, (t) => [
  primaryKey({ columns: [t.matchId, t.cycle] }),
  foreignKey({ columns: [t.matchId], foreignColumns: [matches.id] }),
  check('positive_cycle', sql`${t.cycle}>0`),
])
export const players = pgTable('players', { id: id(), name: text().notNull() })
export const roster = pgTable(
  'roster',
  {
    ...cycle(),
    player: uuid()
      .notNull()
      .references(() => players.id),
    team: text().notNull(),
    position: integer().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.matchId, t.cycle, t.player] }),
    unique().on(t.matchId, t.cycle, t.team, t.position),
    foreignKey({ columns: [t.matchId, t.cycle], foreignColumns: [cycles.matchId, cycles.cycle] }),
  ],
)
const count = (name: string) => integer(name).notNull().default(0)
export const innings = pgTable(
  'innings',
  {
    ...inningsKey(),
    team: text().notNull(),
    runs: count('runs'),
    wickets: count('wickets'),
    legalBalls: count('legal_balls'),
    target: integer(),
    lastSeq: count('last_seq'),
  },
  (t) => [
    primaryKey({ columns: [t.matchId, t.cycle, t.innings] }),
    foreignKey({ columns: [t.matchId, t.cycle], foreignColumns: [cycles.matchId, cycles.cycle] }),
    check(
      'innings_bounds',
      sql`${t.innings} in (1,2) and ${t.runs}>=0 and ${t.wickets} between 0 and 10 and ${t.legalBalls}>=0`,
    ),
  ],
)
export const overs = pgTable(
  'overs',
  {
    ...overKey(),
    firstSeq: integer('first_seq'),
    closingSeq: integer('closing_seq'),
    runs: count('runs'),
    status: text().default('open').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.matchId, t.cycle, t.innings, t.over] }),
    foreignKey({
      columns: [t.matchId, t.cycle, t.innings],
      foreignColumns: [innings.matchId, innings.cycle, innings.innings],
    }),
    check('over_number', sql`${t.over}>0`),
  ],
)
export const balls = pgTable(
  'balls',
  {
    ...overKey(),
    seq: integer().notNull(),
    slot: integer('ball_in_over').notNull(),
    legal: boolean().notNull(),
    batter: uuid()
      .notNull()
      .references(() => players.id),
    bowler: uuid()
      .notNull()
      .references(() => players.id),
    batRuns: count('bat_runs'),
    extras: count('extras'),
    extraType: text('extra_type'),
    wicket: jsonb(),
    score: jsonb('score_after').notNull(),
    commentary: text(),
    createdAt: created(),
  },
  (t) => [
    primaryKey({ columns: [t.matchId, t.seq] }),
    foreignKey({
      columns: [t.matchId, t.cycle, t.innings, t.over],
      foreignColumns: [overs.matchId, overs.cycle, overs.innings, overs.over],
    }),
    index('delivery_history').on(t.matchId, t.cycle, t.innings, t.over, t.seq),
    check(
      'ball_bounds',
      sql`${t.seq}>0 and ${t.slot} between 1 and 6 and ${t.batRuns}>=0 and ${t.extras}>=0`,
    ),
  ],
)
export const predictions = pgTable(
  'predictions',
  {
    id: id(),
    ...overKey(),
    userId: userId(),
    bucket: text().notNull(),
    points: integer(),
    scoredAt: timestamp('scored_at', { withTimezone: true }),
    void: boolean().notNull().default(false),
    createdAt: created(),
  },
  (t) => [
    unique('one_pick').on(t.matchId, t.cycle, t.innings, t.over, t.userId),
    foreignKey({
      columns: [t.matchId, t.cycle, t.innings, t.over],
      foreignColumns: [overs.matchId, overs.cycle, overs.innings, overs.over],
    }),
    check('pick_range', sql`${t.bucket} in ('0-5','6-10','11+') and ${t.points} in (0,3,10)`),
    index('picks_cycle_user').on(t.matchId, t.cycle, t.userId),
  ],
)
export const chat = pgTable(
  'chat_messages',
  {
    id: id(),
    matchId: ref().references(() => matches.id),
    userId: userId(),
    text: text().notNull(),
    status: text().notNull(),
    reason: text(),
    createdAt: created(),
  },
  (t) => [
    index('chat_recent').on(t.matchId, t.status, t.createdAt, t.id),
    check('chat_length', sql`length(${t.text}) between 1 and 280`),
  ],
)
export const summaries = pgTable(
  'summaries',
  { ...inningsKey(), highlights: jsonb().notNull() },
  (t) => [
    primaryKey({ columns: [t.matchId, t.cycle, t.innings] }),
    foreignKey({
      columns: [t.matchId, t.cycle, t.innings],
      foreignColumns: [innings.matchId, innings.cycle, innings.innings],
    }),
  ],
)
export const outbox = pgTable(
  'outbox',
  {
    id: id(),
    matchId: ref().references(() => matches.id),
    kind: text().notNull(),
    payload: jsonb().notNull(),
    createdAt: created(),
    sentAt: timestamp('sent_at', { withTimezone: true }),
  },
  (t) => [
    index('pending_events')
      .on(t.createdAt)
      .where(sql`${t.sentAt} IS NULL`),
  ],
)
export const audit = pgTable(
  'audit',
  {
    id: id(),
    matchId: ref().references(() => matches.id),
    actor: userId(),
    action: text().notNull(),
    createdAt: created(),
  },
  (t) => [index('audit_match').on(t.matchId, t.createdAt)],
)
export const pushKeys = pgTable('push_keys', {
  id: integer().primaryKey(),
  publicKey: text('public_key').notNull(),
  privateKey: text('private_key').notNull(),
})
export const pushDevices = pgTable('push_devices', {
  endpoint: text().primaryKey(),
  auth: text().notNull(),
  p256dh: text().notNull(),
  demo: boolean().notNull(),
  practice: boolean().notNull(),
  batting: text().notNull(),
  silent: boolean().notNull(),
  createdAt: created(),
})
