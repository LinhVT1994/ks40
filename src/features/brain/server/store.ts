import 'server-only';

import { Prisma, type BrainLogLevel } from '@prisma/client';
import { db } from '@/lib/db';
import {
  BRAIN_LIMITS, BRAIN_LOG_RETENTION_DAYS, dedupeKeyOf, levelsFrom, resolveOutcome,
  type ListQuery, type LogInput, type ProjectCreate, type ProjectPatch, type RecordInput, type ResolveInput, type SessionPatch,
} from '../lib/input';

/*
 * Lenote Brain data access. Every function takes the caller's user id and only ever touches that
 * user's rows: a project id from another account is "not found", never "forbidden".
 */

export class BrainError extends Error {
  constructor(readonly status: number, readonly code: string, message: string, readonly extra: Record<string, unknown> = {}) {
    super(message);
  }
}

const notFound = (what: string) => new BrainError(404, 'not_found', `${what} not found`);
const isUniqueViolation = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002';

/* ── Shapes sent back ─────────────────────────────────────────── */

const projectSelect = {
  id: true, name: true, status: true, createdAt: true, updatedAt: true, lastActiveAt: true,
  fingerprints: { select: { value: true }, orderBy: { createdAt: 'asc' } },
  _count: { select: { sessions: true, records: true, logs: true } },
} satisfies Prisma.BrainProjectSelect;

type ProjectRow = Prisma.BrainProjectGetPayload<{ select: typeof projectSelect }>;

export const projectOut = (p: ProjectRow) => ({
  id: p.id, name: p.name, status: p.status,
  fingerprints: p.fingerprints.map(f => f.value),
  counts: p._count,
  createdAt: p.createdAt, updatedAt: p.updatedAt, lastActiveAt: p.lastActiveAt,
});

const sessionSelect = {
  id: true, key: true, title: true, startedAt: true, lastAt: true, endedAt: true,
  _count: { select: { records: true, logs: true } },
} satisfies Prisma.BrainSessionSelect;

type SessionRow = Prisma.BrainSessionGetPayload<{ select: typeof sessionSelect }>;

const sessionOut = (s: SessionRow) => ({
  id: s.id, key: s.key, title: s.title, startedAt: s.startedAt, lastAt: s.lastAt, endedAt: s.endedAt, counts: s._count,
});

const recordSelect = { id: true, kind: true, data: true, createdAt: true, session: { select: { key: true } } } satisfies Prisma.BrainRecordSelect;
type RecordRow = Prisma.BrainRecordGetPayload<{ select: typeof recordSelect }>;
const recordOut = (r: RecordRow) => ({ id: r.id, kind: r.kind, session: r.session?.key ?? null, data: r.data, createdAt: r.createdAt });

const logSelect = { id: true, level: true, message: true, source: true, data: true, at: true, createdAt: true, session: { select: { key: true } } } satisfies Prisma.BrainLogSelect;
type LogRow = Prisma.BrainLogGetPayload<{ select: typeof logSelect }>;
const logOut = (l: LogRow) => ({
  id: l.id, level: l.level.toLowerCase(), message: l.message, source: l.source, session: l.session?.key ?? null, data: l.data, at: l.at, createdAt: l.createdAt,
});

/** Page `rows` (fetched with limit + 1) into items and the cursor for the next page. */
function page<T extends { id: string }, O>(rows: T[], limit: number, out: (r: T) => O) {
  const more = rows.length > limit;
  const items = more ? rows.slice(0, limit) : rows;
  return { items: items.map(out), nextCursor: more ? items[items.length - 1].id : null };
}

/* ── Account ──────────────────────────────────────────────────── */

export async function usage(userId: string) {
  const [projects, records, bytes, logs] = await Promise.all([
    db.brainProject.count({ where: { userId } }),
    db.brainRecord.count({ where: { userId } }),
    db.brainRecord.aggregate({ where: { userId }, _sum: { size: true } }),
    db.brainLog.count({ where: { userId } }),
  ]);
  return {
    usage: { projects, records, recordBytes: bytes._sum.size ?? 0, logs },
    limits: {
      projects: BRAIN_LIMITS.projects, records: BRAIN_LIMITS.records, recordBytes: BRAIN_LIMITS.recordBytesTotal,
      logs: BRAIN_LIMITS.logs, logRetentionDays: BRAIN_LOG_RETENTION_DAYS,
    },
  };
}

/* ── Projects ─────────────────────────────────────────────────── */

/** The caller's project, or 404. */
export async function ownProject(userId: string, projectId: string) {
  const p = await db.brainProject.findFirst({ where: { id: projectId, userId }, select: { id: true } });
  if (!p) throw notFound('Project');
  return p.id;
}

async function assertProjectRoom(userId: string) {
  if (await db.brainProject.count({ where: { userId } }) >= BRAIN_LIMITS.projects) {
    throw new BrainError(403, 'quota_exceeded', `You can keep at most ${BRAIN_LIMITS.projects} projects. Delete or merge some first.`);
  }
}

export async function listProjects(userId: string, q: ListQuery) {
  const rows = await db.brainProject.findMany({
    where: { userId, ...(q.q ? { name: { contains: q.q, mode: 'insensitive' } } : {}) },
    orderBy: [{ lastActiveAt: 'desc' }, { id: 'desc' }],
    take: q.limit + 1, ...(q.cursor ? { cursor: { id: q.cursor }, skip: 1 } : {}),
    select: projectSelect,
  });
  return page(rows, q.limit, projectOut);
}

export async function getProject(userId: string, projectId: string) {
  const p = await db.brainProject.findFirst({ where: { id: projectId, userId }, select: projectSelect });
  if (!p) throw notFound('Project');
  return projectOut(p);
}

export async function createProject(userId: string, input: ProjectCreate) {
  await assertProjectRoom(userId);
  try {
    const p = await db.brainProject.create({
      data: {
        userId, name: input.name, status: input.status,
        fingerprints: { create: input.fingerprints.map(value => ({ userId, value })) },
      },
      select: projectSelect,
    });
    return projectOut(p);
  } catch (e) {
    if (isUniqueViolation(e)) throw new BrainError(409, 'fingerprint_taken', 'One of these fingerprints already belongs to another project. Use POST /api/brain/resolve instead.');
    throw e;
  }
}

export async function updateProject(userId: string, projectId: string, patch: ProjectPatch) {
  await ownProject(userId, projectId);
  const p = await db.brainProject.update({ where: { id: projectId }, data: patch, select: projectSelect });
  return projectOut(p);
}

export async function deleteProject(userId: string, projectId: string) {
  const { count } = await db.brainProject.deleteMany({ where: { id: projectId, userId } });
  if (!count) throw notFound('Project');
}

/**
 * Find the caller's project from the fingerprints a client sees, or make one. A project that matches
 * learns the fingerprints it did not have yet, so a file that is renamed or moved to the cloud still
 * finds its way back. Fingerprints of two different projects: 409, the user decides (merge or forget one).
 */
export async function resolveProject(userId: string, input: ResolveInput, attempt = 0): Promise<{ project: ReturnType<typeof projectOut>; created: boolean; matched: string | null }> {
  const matches = await db.brainFingerprint.findMany({
    where: { userId, value: { in: input.fingerprints } },
    select: { projectId: true, value: true },
  });
  const outcome = resolveOutcome(matches);

  if (outcome.kind === 'conflict') {
    const projects = await db.brainProject.findMany({ where: { id: { in: outcome.projectIds }, userId }, select: projectSelect });
    throw new BrainError(409, 'conflict', 'These fingerprints belong to more than one project. Merge them, or remove the wrong fingerprint, then try again.', {
      projects: projects.map(projectOut),
    });
  }

  try {
    if (outcome.kind === 'one') {
      const known = new Set(matches.map(m => m.value));
      const fresh = input.fingerprints.filter(f => !known.has(f));
      if (fresh.length) {
        await db.brainFingerprint.createMany({ data: fresh.map(value => ({ userId, projectId: outcome.projectId, value })), skipDuplicates: true });
      }
      const matched = input.fingerprints.find(f => known.has(f)) ?? null;
      const p = await db.brainProject.update({ where: { id: outcome.projectId }, data: { lastActiveAt: new Date() }, select: projectSelect });
      return { project: projectOut(p), created: false, matched };
    }

    await assertProjectRoom(userId);
    const p = await db.brainProject.create({
      data: {
        userId,
        name: input.name ?? input.fingerprints[0].slice(0, BRAIN_LIMITS.nameChars),
        fingerprints: { create: input.fingerprints.map(value => ({ userId, value })) },
      },
      select: projectSelect,
    });
    return { project: projectOut(p), created: true, matched: null };
  } catch (e) {
    // Another request claimed one of the fingerprints at the same moment: look again.
    if (isUniqueViolation(e) && attempt < 2) return resolveProject(userId, input, attempt + 1);
    throw e;
  }
}

export async function removeFingerprint(userId: string, projectId: string, value: string) {
  await ownProject(userId, projectId);
  const { count } = await db.brainFingerprint.deleteMany({ where: { userId, projectId, value } });
  if (!count) throw notFound('Fingerprint');
}

/**
 * Move everything of project `fromId` into `intoId` and delete `fromId`. Sessions with the same key
 * become one: the moved session's records and logs join the existing one.
 */
export async function mergeProjects(userId: string, intoId: string, fromId: string) {
  if (intoId === fromId) throw new BrainError(400, 'invalid_request', 'Cannot merge a project into itself');
  await ownProject(userId, intoId);
  await ownProject(userId, fromId);

  await db.$transaction(async tx => {
    const [fromSessions, intoSessions] = await Promise.all([
      tx.brainSession.findMany({ where: { projectId: fromId }, select: { id: true, key: true, startedAt: true, lastAt: true } }),
      tx.brainSession.findMany({ where: { projectId: intoId }, select: { id: true, key: true, startedAt: true, lastAt: true } }),
    ]);
    const intoByKey = new Map(intoSessions.map(s => [s.key, s]));
    for (const s of fromSessions) {
      const twin = intoByKey.get(s.key);
      if (!twin) continue;
      await tx.brainRecord.updateMany({ where: { sessionId: s.id }, data: { sessionId: twin.id } });
      await tx.brainLog.updateMany({ where: { sessionId: s.id }, data: { sessionId: twin.id } });
      await tx.brainSession.update({
        where: { id: twin.id },
        data: {
          startedAt: s.startedAt < twin.startedAt ? s.startedAt : twin.startedAt,
          lastAt: s.lastAt > twin.lastAt ? s.lastAt : twin.lastAt,
        },
      });
      await tx.brainSession.delete({ where: { id: s.id } });
    }
    await tx.brainSession.updateMany({ where: { projectId: fromId }, data: { projectId: intoId } });
    // Dedupe keys are unique per project; drop those that would collide rather than fail the merge.
    await tx.$executeRaw`UPDATE "BrainRecord" r SET "dedupeKey" = NULL WHERE r."projectId" = ${fromId} AND r."dedupeKey" IN (SELECT "dedupeKey" FROM "BrainRecord" WHERE "projectId" = ${intoId} AND "dedupeKey" IS NOT NULL)`;
    await tx.$executeRaw`UPDATE "BrainLog" l SET "dedupeKey" = NULL WHERE l."projectId" = ${fromId} AND l."dedupeKey" IN (SELECT "dedupeKey" FROM "BrainLog" WHERE "projectId" = ${intoId} AND "dedupeKey" IS NOT NULL)`;
    await tx.brainRecord.updateMany({ where: { projectId: fromId }, data: { projectId: intoId } });
    await tx.brainLog.updateMany({ where: { projectId: fromId }, data: { projectId: intoId } });
    await tx.brainFingerprint.updateMany({ where: { projectId: fromId }, data: { projectId: intoId } });
    await tx.brainProject.update({ where: { id: intoId }, data: { lastActiveAt: new Date() } });
    await tx.brainProject.delete({ where: { id: fromId } });
  }, { timeout: 30_000 });

  return getProject(userId, intoId);
}

/* ── Sessions ─────────────────────────────────────────────────── */

/** The session with this key in the project, created on first use; its lastAt moves to now. */
async function touchSession(projectId: string, key: string) {
  const s = await db.brainSession.upsert({
    where: { projectId_key: { projectId, key } },
    create: { projectId, key },
    update: { lastAt: new Date() },
    select: { id: true },
  });
  return s.id;
}

/** Session ids for the keys used in one request, each touched once. */
async function sessionIds(projectId: string, keys: (string | null)[]) {
  const ids = new Map<string, string>();
  for (const key of new Set(keys.filter((k): k is string => !!k))) ids.set(key, await touchSession(projectId, key));
  return ids;
}

async function findSession(userId: string, projectId: string, key: string) {
  await ownProject(userId, projectId);
  const s = await db.brainSession.findUnique({ where: { projectId_key: { projectId, key } }, select: sessionSelect });
  if (!s) throw notFound('Session');
  return s;
}

export async function listSessions(userId: string, projectId: string, q: ListQuery) {
  await ownProject(userId, projectId);
  const rows = await db.brainSession.findMany({
    where: {
      projectId,
      ...(q.since || q.until ? { lastAt: { ...(q.since ? { gte: q.since } : {}), ...(q.until ? { lte: q.until } : {}) } } : {}),
      ...(q.q ? { OR: [{ title: { contains: q.q, mode: 'insensitive' } }, { key: { contains: q.q, mode: 'insensitive' } }] } : {}),
    },
    orderBy: [{ lastAt: q.order }, { id: q.order }],
    take: q.limit + 1, ...(q.cursor ? { cursor: { id: q.cursor }, skip: 1 } : {}),
    select: sessionSelect,
  });
  return page(rows, q.limit, sessionOut);
}

export async function getSession(userId: string, projectId: string, key: string) {
  return sessionOut(await findSession(userId, projectId, key));
}

export async function updateSession(userId: string, projectId: string, key: string, patch: SessionPatch) {
  const s = await findSession(userId, projectId, key);
  const updated = await db.brainSession.update({
    where: { id: s.id },
    data: {
      ...('title' in patch ? { title: patch.title } : {}),
      ...('ended' in patch ? { endedAt: patch.ended ? (s.endedAt ?? new Date()) : null } : {}),
    },
    select: sessionSelect,
  });
  return sessionOut(updated);
}

export async function deleteSession(userId: string, projectId: string, key: string) {
  const s = await findSession(userId, projectId, key);
  await db.brainSession.delete({ where: { id: s.id } });
}

/* ── Records ──────────────────────────────────────────────────── */

async function assertRecordRoom(userId: string, adding: RecordInput[]) {
  const [count, bytes] = await Promise.all([
    db.brainRecord.count({ where: { userId } }),
    db.brainRecord.aggregate({ where: { userId }, _sum: { size: true } }),
  ]);
  if (count + adding.length > BRAIN_LIMITS.records) {
    throw new BrainError(403, 'quota_exceeded', `You can keep at most ${BRAIN_LIMITS.records} records. Delete old sessions or records first.`);
  }
  const extra = adding.reduce((n, r) => n + r.size, 0);
  if ((bytes._sum.size ?? 0) + extra > BRAIN_LIMITS.recordBytesTotal) {
    throw new BrainError(403, 'quota_exceeded', `Your records may take at most ${BRAIN_LIMITS.recordBytesTotal / 1024 / 1024} MB. Delete old sessions or records first.`);
  }
}

export async function addRecords(userId: string, projectId: string, session: string | null, items: RecordInput[], idempotencyKey: string | null) {
  await ownProject(userId, projectId);
  await assertRecordRoom(userId, items);
  const sessionId = session ? (await sessionIds(projectId, [session])).get(session)! : null;
  const created = await db.brainRecord.createManyAndReturn({
    data: items.map((r, i) => ({
      userId, projectId, sessionId, kind: r.kind, size: r.size,
      data: r.data as Prisma.InputJsonObject, dedupeKey: dedupeKeyOf(idempotencyKey, i),
    })),
    skipDuplicates: true,
    select: { id: true },
  });
  await db.brainProject.update({ where: { id: projectId }, data: { lastActiveAt: new Date() } });
  return { created: created.length, skipped: items.length - created.length, ids: created.map(r => r.id) };
}

function recordWhere(projectId: string, sessionId: string | null | undefined, q: ListQuery): Prisma.BrainRecordWhereInput {
  return {
    projectId,
    ...(sessionId !== undefined ? { sessionId } : {}),
    ...(q.kind ? { kind: q.kind } : {}),
    ...(q.since || q.until ? { createdAt: { ...(q.since ? { gte: q.since } : {}), ...(q.until ? { lte: q.until } : {}) } } : {}),
    ...(q.where ? { data: { path: q.where.path, equals: q.where.value === null ? Prisma.JsonNull : q.where.value } } : {}),
  };
}

/**
 * Records of a project. `scope`: 'all' (default), 'loose' (not in any session) or a session key.
 * `q.session` in the query string does the same as a session key.
 */
export async function listRecords(userId: string, projectId: string, q: ListQuery, scope: 'all' | 'loose' | { session: string } = 'all') {
  await ownProject(userId, projectId);
  const key = typeof scope === 'object' ? scope.session : q.session;
  let sessionId: string | null | undefined;
  if (key) {
    const s = await db.brainSession.findUnique({ where: { projectId_key: { projectId, key } }, select: { id: true } });
    if (!s) {
      if (typeof scope === 'object') throw notFound('Session');
      return { items: [], nextCursor: null };
    }
    sessionId = s.id;
  } else if (scope === 'loose') {
    sessionId = null;
  }
  const rows = await db.brainRecord.findMany({
    where: recordWhere(projectId, sessionId, q),
    orderBy: [{ createdAt: q.order }, { id: q.order }],
    take: q.limit + 1, ...(q.cursor ? { cursor: { id: q.cursor }, skip: 1 } : {}),
    select: recordSelect,
  });
  return page(rows, q.limit, recordOut);
}

export async function getRecord(userId: string, projectId: string, id: string) {
  const r = await db.brainRecord.findFirst({ where: { id, projectId, userId }, select: recordSelect });
  if (!r) throw notFound('Record');
  return recordOut(r);
}

export async function deleteRecord(userId: string, projectId: string, id: string) {
  const { count } = await db.brainRecord.deleteMany({ where: { id, projectId, userId } });
  if (!count) throw notFound('Record');
}

/* ── Logs ─────────────────────────────────────────────────────── */

export async function addLogs(userId: string, projectId: string, defaultSession: string | null, items: LogInput[], idempotencyKey: string | null) {
  await ownProject(userId, projectId);
  if (await db.brainLog.count({ where: { userId } }) + items.length > BRAIN_LIMITS.logs) {
    throw new BrainError(403, 'quota_exceeded', `You can keep at most ${BRAIN_LIMITS.logs} log lines. Delete old logs first (DELETE …/logs?before=…).`);
  }
  const ids = await sessionIds(projectId, items.map(l => l.session ?? defaultSession));
  const created = await db.brainLog.createManyAndReturn({
    data: items.map((l, i) => {
      const key = l.session ?? defaultSession;
      return {
        userId, projectId, sessionId: key ? ids.get(key)! : null,
        level: l.level as BrainLogLevel, message: l.message, source: l.source,
        data: l.data === null ? Prisma.DbNull : (l.data as Prisma.InputJsonValue),
        at: l.at, dedupeKey: dedupeKeyOf(idempotencyKey, i),
      };
    }),
    skipDuplicates: true,
    select: { id: true },
  });
  await db.brainProject.update({ where: { id: projectId }, data: { lastActiveAt: new Date() } });
  return { created: created.length, skipped: items.length - created.length };
}

export async function listLogs(userId: string, projectId: string, q: ListQuery) {
  await ownProject(userId, projectId);
  let sessionId: string | undefined;
  if (q.session) {
    const s = await db.brainSession.findUnique({ where: { projectId_key: { projectId, key: q.session } }, select: { id: true } });
    if (!s) return { items: [], nextCursor: null };
    sessionId = s.id;
  }
  const rows = await db.brainLog.findMany({
    where: {
      projectId,
      ...(sessionId ? { sessionId } : {}),
      ...(q.level ? { level: { in: levelsFrom(q.level) as BrainLogLevel[] } } : {}),
      ...(q.source ? { source: q.source } : {}),
      ...(q.q ? { message: { contains: q.q, mode: 'insensitive' } } : {}),
      ...(q.since || q.until ? { at: { ...(q.since ? { gte: q.since } : {}), ...(q.until ? { lte: q.until } : {}) } } : {}),
    },
    orderBy: [{ at: q.order }, { id: q.order }],
    take: q.limit + 1, ...(q.cursor ? { cursor: { id: q.cursor }, skip: 1 } : {}),
    select: logSelect,
  });
  return page(rows, q.limit, logOut);
}

export async function deleteLogs(userId: string, projectId: string, before: Date | null) {
  await ownProject(userId, projectId);
  const { count } = await db.brainLog.deleteMany({ where: { projectId, userId, ...(before ? { at: { lt: before } } : {}) } });
  return { deleted: count };
}

/** Cron: drop log lines older than the retention period, for every user. */
export async function pruneOldLogs(now = new Date()) {
  const cutoff = new Date(now.getTime() - BRAIN_LOG_RETENTION_DAYS * 24 * 3600_000);
  const { count } = await db.brainLog.deleteMany({ where: { createdAt: { lt: cutoff } } });
  return { deleted: count };
}
