import 'server-only';

import { Prisma, type BrainLogLevel } from '@prisma/client';
import { createHash } from 'node:crypto';
import { db } from '@/lib/db';
import { logger } from '@/lib/logger';
import { deleteStoredFile, storePrivateFile } from '@/lib/private-files';
import {
  BRAIN_LIMITS, BRAIN_LOG_RETENTION_DAYS, BRAIN_STALE_DAYS, dedupeKeyOf, levelsFrom, resolveOutcome, storageExtension,
  type FileMeta, type LinkInput, type ListQuery, type LogInput, type MemoryInput, type MemoryPatch, type ProjectCreate, type ProjectPatch, type RecordInput, type ResolveInput, type SessionPatch, type SupersededMode,
} from '../lib/input';
import { treeOutline } from '../lib/treeLayout';
import { emitBrain } from './live';
import { buildAdjacency, checkTree, decisionTree, fold, recall, walkTree, shortestPath, similarMemories as alike, trace, treeRoots, type MemLink, type MemNode, type PathStep, type Relation, type TreeNode } from '../lib/memoryGraph';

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
  _count: { select: { sessions: true, records: true, logs: true, files: true } },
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
  _count: { select: { records: true, logs: true, files: true } },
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

const fileSelect = {
  id: true, name: true, mime: true, size: true, sha256: true, kind: true, note: true, createdAt: true, session: { select: { key: true } },
} satisfies Prisma.BrainFileSelect;
type FileRow = Prisma.BrainFileGetPayload<{ select: typeof fileSelect }>;
export const fileOut = (f: FileRow) => ({
  id: f.id, name: f.name, mime: f.mime, size: f.size, sha256: f.sha256, kind: f.kind, note: f.note, session: f.session?.key ?? null, createdAt: f.createdAt,
});

/** Tell the admin's live map about a memory written or changed. */
const liveMemory = (userId: string, m: { id: string; project: { id: string } | null; title: string; kind: string | null; pinned: boolean; tags: string[] }, created: boolean) =>
  emitBrain({ type: 'memory', userId, created, memory: { id: m.id, projectId: m.project?.id ?? null, title: m.title, kind: m.kind, pinned: m.pinned, tags: m.tags } });

/** Page `rows` (fetched with limit + 1) into items and the cursor for the next page. */
function page<T extends { id: string }, O>(rows: T[], limit: number, out: (r: T) => O) {
  const more = rows.length > limit;
  const items = more ? rows.slice(0, limit) : rows;
  return { items: items.map(out), nextCursor: more ? items[items.length - 1].id : null };
}

/* ── Account ──────────────────────────────────────────────────── */

export async function usage(userId: string) {
  const [projects, records, bytes, logs, files, memories] = await Promise.all([
    db.brainProject.count({ where: { userId } }),
    db.brainRecord.count({ where: { userId } }),
    db.brainRecord.aggregate({ where: { userId }, _sum: { size: true } }),
    db.brainLog.count({ where: { userId } }),
    db.brainFile.aggregate({ where: { userId }, _count: { _all: true }, _sum: { size: true } }),
    db.brainMemory.count({ where: { userId } }),
  ]);
  return {
    usage: { projects, records, recordBytes: bytes._sum.size ?? 0, logs, files: files._count._all, fileBytes: files._sum.size ?? 0, memories },
    limits: {
      projects: BRAIN_LIMITS.projects, records: BRAIN_LIMITS.records, recordBytes: BRAIN_LIMITS.recordBytesTotal,
      logs: BRAIN_LIMITS.logs, logRetentionDays: BRAIN_LOG_RETENTION_DAYS,
      files: BRAIN_LIMITS.files, fileBytes: BRAIN_LIMITS.fileBytesTotal, fileBytesEach: BRAIN_LIMITS.fileBytes,
      memories: BRAIN_LIMITS.memories,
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
    emitBrain({ type: 'project', userId, project: { id: p.id, name: p.name, status: p.status } });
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
  const stored = await db.brainFile.findMany({ where: { projectId, userId }, select: { storageKey: true } });
  const { count } = await db.brainProject.deleteMany({ where: { id: projectId, userId } });
  if (!count) throw notFound('Project');
  emitBrain({ type: 'remove', userId, what: 'project', id: projectId });
  await dropStored(stored.map(f => f.storageKey));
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
    emitBrain({ type: 'project', userId, project: { id: p.id, name: p.name, status: p.status } });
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
      await tx.brainFile.updateMany({ where: { sessionId: s.id }, data: { sessionId: twin.id } });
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
    await tx.$executeRaw`UPDATE "BrainFile" f SET "dedupeKey" = NULL WHERE f."projectId" = ${fromId} AND f."dedupeKey" IN (SELECT "dedupeKey" FROM "BrainFile" WHERE "projectId" = ${intoId} AND "dedupeKey" IS NOT NULL)`;
    await tx.brainLog.updateMany({ where: { projectId: fromId }, data: { projectId: intoId } });
    await tx.brainFile.updateMany({ where: { projectId: fromId }, data: { projectId: intoId } });
    await tx.brainFingerprint.updateMany({ where: { projectId: fromId }, data: { projectId: intoId } });
    // Memories keep their key under the new project, unless the project already has one with that key.
    await tx.$executeRaw`UPDATE "BrainMemory" m SET "scopeKey" = NULL WHERE m."projectId" = ${fromId} AND m."scopeKey" IS NOT NULL AND EXISTS (SELECT 1 FROM "BrainMemory" o WHERE o."userId" = m."userId" AND o."scopeKey" = ${intoId}::text || substr(m."scopeKey", length(${fromId}::text) + 1))`;
    await tx.$executeRaw`UPDATE "BrainMemory" SET "scopeKey" = ${intoId}::text || substr("scopeKey", length(${fromId}::text) + 1) WHERE "projectId" = ${fromId} AND "scopeKey" IS NOT NULL`;
    await tx.brainMemory.updateMany({ where: { projectId: fromId }, data: { projectId: intoId } });
    await tx.brainProject.update({ where: { id: intoId }, data: { lastActiveAt: new Date() } });
    await tx.brainProject.delete({ where: { id: fromId } });
  }, { timeout: 30_000 });

  emitBrain({ type: 'remove', userId, what: 'project', id: fromId });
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
  const stored = await db.brainFile.findMany({ where: { sessionId: s.id }, select: { storageKey: true } });
  await db.brainSession.delete({ where: { id: s.id } });
  emitBrain({ type: 'remove', userId, what: 'session', id: key, projectId });
  await dropStored(stored.map(f => f.storageKey));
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
  if (created.length) emitBrain({ type: 'records', userId, projectId, session, count: created.length, kinds: [...new Set(items.map(r => r.kind).filter((k): k is string => !!k))] });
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
  if (created.length) {
    const level = (l: LogInput) => String(l.level).toUpperCase();
    emitBrain({
      type: 'logs', userId, projectId, session: defaultSession ?? items.find(l => l.session)?.session ?? null, count: created.length,
      errors: items.filter(l => level(l) === 'ERROR').length, warns: items.filter(l => level(l) === 'WARN').length,
      sources: [...new Set(items.map(l => l.source).filter((x): x is string => !!x))],
    });
  }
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

/* ── Files ────────────────────────────────────────────────────── */

export type FileUpload = FileMeta & { name: string; mime: string; bytes: Buffer };

/** Remove stored bytes after their rows are gone. Failures are logged, not thrown: the rows are what count. */
async function dropStored(keys: string[]) {
  for (const key of keys) {
    await deleteStoredFile(key).catch(err => logger.warn({ err, key }, 'brain file: could not delete stored bytes'));
  }
}

async function assertFileRoom(userId: string, adding: FileUpload[]) {
  const agg = await db.brainFile.aggregate({ where: { userId }, _count: { _all: true }, _sum: { size: true } });
  if (agg._count._all + adding.length > BRAIN_LIMITS.files) {
    throw new BrainError(403, 'quota_exceeded', `You can keep at most ${BRAIN_LIMITS.files} files. Delete some first.`);
  }
  const extra = adding.reduce((n, f) => n + f.bytes.length, 0);
  if ((agg._sum.size ?? 0) + extra > BRAIN_LIMITS.fileBytesTotal) {
    throw new BrainError(403, 'quota_exceeded', `Your files may take at most ${BRAIN_LIMITS.fileBytesTotal / 1024 / 1024} MB. Delete some first.`);
  }
}

/**
 * Store files in the project (and session, when given). With an idempotency key, a retried upload
 * returns the files already stored instead of storing them twice.
 */
export async function addFiles(userId: string, projectId: string, session: string | null, items: FileUpload[], idempotencyKey: string | null) {
  await ownProject(userId, projectId);
  for (const f of items) {
    if (f.bytes.length > BRAIN_LIMITS.fileBytes) throw new BrainError(413, 'too_large', `"${f.name}" is larger than ${BRAIN_LIMITS.fileBytes / 1024 / 1024} MB`);
  }
  const keys = items.map((_, i) => dedupeKeyOf(idempotencyKey, i));
  const already = idempotencyKey
    ? await db.brainFile.findMany({ where: { projectId, dedupeKey: { in: keys.filter((k): k is string => !!k) } }, select: { ...fileSelect, dedupeKey: true } })
    : [];
  const seen = new Map(already.map(f => [f.dedupeKey, f]));
  const fresh = items.filter((_, i) => !seen.has(keys[i]));
  await assertFileRoom(userId, fresh);
  const sessionId = session ? (await sessionIds(projectId, [session])).get(session)! : null;

  const out: ReturnType<typeof fileOut>[] = [];
  let created = 0;
  for (const [i, f] of items.entries()) {
    const prior = seen.get(keys[i]);
    if (prior) { out.push(fileOut(prior)); continue; }
    const storageKey = await storePrivateFile(f.bytes, 'brain', storageExtension(f.name), f.mime);
    try {
      const row = await db.brainFile.create({
        data: {
          userId, projectId, sessionId, name: f.name, mime: f.mime, size: f.bytes.length, kind: f.kind, note: f.note,
          sha256: createHash('sha256').update(f.bytes).digest('hex'), storageKey, dedupeKey: keys[i],
        },
        select: fileSelect,
      });
      out.push(fileOut(row));
      created++;
    } catch (e) {
      await dropStored([storageKey]);
      // A concurrent retry with the same key won the race: answer with its file.
      if (isUniqueViolation(e) && keys[i]) {
        const twin = await db.brainFile.findFirst({ where: { projectId, dedupeKey: keys[i] }, select: fileSelect });
        if (twin) { out.push(fileOut(twin)); continue; }
      }
      throw e;
    }
  }
  await db.brainProject.update({ where: { id: projectId }, data: { lastActiveAt: new Date() } });
  if (created) emitBrain({ type: 'files', userId, projectId, session, count: created });
  return { created, skipped: items.length - created, files: out };
}

export async function listFiles(userId: string, projectId: string, q: ListQuery, scope: 'all' | { session: string } = 'all') {
  await ownProject(userId, projectId);
  const key = typeof scope === 'object' ? scope.session : q.session;
  let sessionId: string | undefined;
  if (key) {
    const s = await db.brainSession.findUnique({ where: { projectId_key: { projectId, key } }, select: { id: true } });
    if (!s) {
      if (typeof scope === 'object') throw notFound('Session');
      return { items: [], nextCursor: null };
    }
    sessionId = s.id;
  }
  const rows = await db.brainFile.findMany({
    where: {
      projectId, ...(sessionId ? { sessionId } : {}), ...(q.kind ? { kind: q.kind } : {}),
      ...(q.q ? { name: { contains: q.q, mode: 'insensitive' } } : {}),
      ...(q.since || q.until ? { createdAt: { ...(q.since ? { gte: q.since } : {}), ...(q.until ? { lte: q.until } : {}) } } : {}),
    },
    orderBy: [{ createdAt: q.order }, { id: q.order }],
    take: q.limit + 1, ...(q.cursor ? { cursor: { id: q.cursor }, skip: 1 } : {}),
    select: fileSelect,
  });
  return page(rows, q.limit, fileOut);
}

/* ── Memories ─────────────────────────────────────────────────── */

const memorySelect = {
  id: true, title: true, content: true, kind: true, tags: true, pinned: true, source: true, scopeKey: true, reviewedAt: true, createdAt: true, updatedAt: true,
  project: { select: { id: true, name: true } }, session: { select: { key: true } },
  _count: { select: { linksOut: true, linksIn: true } },
  // The memory that replaces this one, if any (newest first).
  linksIn: { where: { relation: 'supersedes' }, orderBy: { createdAt: 'desc' }, take: 1, select: { from: { select: { id: true, title: true } } } },
} satisfies Prisma.BrainMemorySelect;
type MemoryRow = Prisma.BrainMemoryGetPayload<{ select: typeof memorySelect }>;
export const memoryOut = (m: MemoryRow) => ({
  id: m.id, title: m.title, content: m.content, kind: m.kind, tags: m.tags, pinned: m.pinned, source: m.source,
  key: m.scopeKey ? m.scopeKey.slice(m.scopeKey.indexOf(':') + 1) : null,
  project: m.project, session: m.session?.key ?? null, links: m._count.linksOut + m._count.linksIn,
  /** Written by a tool and not looked over since its last change. */
  unreviewed: !!m.source && (!m.reviewedAt || m.reviewedAt < m.updatedAt),
  reviewedAt: m.reviewedAt,
  /** Neither changed nor looked over for BRAIN_STALE_DAYS. */
  stale: Math.max(m.updatedAt.getTime(), m.reviewedAt?.getTime() ?? 0) < Date.now() - BRAIN_STALE_DAYS * 86_400_000,
  /** The memory that replaces this one, if any. */
  supersededBy: m.linksIn[0]?.from ?? null,
  createdAt: m.createdAt, updatedAt: m.updatedAt,
});

/** Where-clauses for the review filters, shared by the list and the counts. */
const reviewWhere = {
  unreviewed: (): Prisma.BrainMemoryWhereInput => ({
    source: { not: null }, OR: [{ reviewedAt: null }, { reviewedAt: { lt: db.brainMemory.fields.updatedAt } }],
  }),
  stale: (now = new Date()): Prisma.BrainMemoryWhereInput => {
    const cutoff = new Date(now.getTime() - BRAIN_STALE_DAYS * 86_400_000);
    return { updatedAt: { lt: cutoff }, OR: [{ reviewedAt: null }, { reviewedAt: { lt: cutoff } }] };
  },
  superseded: (mode: SupersededMode): Prisma.BrainMemoryWhereInput =>
    mode === 'include' ? {} : mode === 'only' ? { linksIn: { some: { relation: 'supersedes' } } } : { linksIn: { none: { relation: 'supersedes' } } },
};
export type MemoryView = ReturnType<typeof memoryOut>;

const scopeKeyOf = (project: string | null, key: string) => `${project ?? 'global'}:${key}`;

export type MemoryFilter = {
  /** undefined: every memory; null: only shared ones; an id: that project's (and shared ones, with includeGlobal). */
  project?: string | null;
  includeGlobal?: boolean;
  tag?: string | null;
  pinned?: boolean;
  unreviewed?: boolean;
  stale?: boolean;
  /** Default "exclude": a replaced memory is history, not something to act on. */
  superseded?: SupersededMode;
};

/** Memories, pinned first, then the latest changed. q searches title and content; kind, since and until filter. */
export async function listMemories(userId: string, q: ListQuery, f: MemoryFilter = {}) {
  if (f.project) await ownProject(userId, f.project);
  const scope: Prisma.BrainMemoryWhereInput = f.project === undefined ? {}
    : f.project === null ? { projectId: null }
    : f.includeGlobal ? { OR: [{ projectId: f.project }, { projectId: null }] } : { projectId: f.project };
  // A project's own version of a shared memory (same key) stands in for it there: the shared one is left out.
  const shadowed = f.project && f.includeGlobal ? await shadowedKeys(userId, f.project) : [];
  const unshadowed: Prisma.BrainMemoryWhereInput = shadowed.length ? { OR: [{ scopeKey: null }, { scopeKey: { notIn: shadowed } }] } : {};
  const rows = await db.brainMemory.findMany({
    where: {
      AND: [
        { userId }, scope, unshadowed,
        q.kind ? { kind: q.kind } : {},
        f.tag ? { tags: { has: f.tag } } : {},
        f.pinned ? { pinned: true } : {},
        f.unreviewed ? reviewWhere.unreviewed() : {},
        f.stale ? reviewWhere.stale() : {},
        reviewWhere.superseded(f.superseded ?? 'exclude'),
        q.q ? { OR: [{ title: { contains: q.q, mode: 'insensitive' } }, { content: { contains: q.q, mode: 'insensitive' } }, { tags: { has: q.q.toLowerCase() } }] } : {},
        q.since || q.until ? { updatedAt: { ...(q.since ? { gte: q.since } : {}), ...(q.until ? { lte: q.until } : {}) } } : {},
      ],
    },
    orderBy: [{ pinned: 'desc' }, { updatedAt: q.order }, { id: q.order }],
    take: q.limit + 1, ...(q.cursor ? { cursor: { id: q.cursor }, skip: 1 } : {}),
    select: memorySelect,
  });
  const out = page(rows, q.limit, memoryOut);
  return { ...out, items: await withOverrides(userId, out.items) };
}

/* ── Project rules over shared ones ──────────────────────────── */

const keyPart = (scopeKey: string) => scopeKey.slice(scopeKey.indexOf(':') + 1);

/** The scope keys of the shared memories a project has its own version of (a memory there with the same key). */
async function shadowedKeys(userId: string, project: string) {
  const own = await db.brainMemory.findMany({ where: { userId, projectId: project, scopeKey: { not: null } }, select: { scopeKey: true } });
  return own.map(r => scopeKeyOf(null, keyPart(r.scopeKey!)));
}

export type OverrideNote = {
  /** A project memory standing in for this shared one (same key) in its project. */
  overrides: { id: string; title: string } | null;
  /** For a shared memory: the projects that have their own version of it. */
  overriddenIn: { id: string; project: { id: string; name: string } }[];
};

/** Adds which shared memory each project memory stands in for, and which projects override each shared one. */
export async function withOverrides<T extends MemoryView>(userId: string, items: T[]): Promise<(T & OverrideNote)[]> {
  const localKeys = [...new Set(items.filter(m => m.project && m.key).map(m => scopeKeyOf(null, m.key!)))];
  const sharedKeys = [...new Set(items.filter(m => !m.project && m.key).map(m => m.key!))];
  const [shared, local] = await Promise.all([
    localKeys.length ? db.brainMemory.findMany({ where: { userId, scopeKey: { in: localKeys } }, select: { id: true, title: true, scopeKey: true } }) : [],
    sharedKeys.length ? db.brainMemory.findMany({
      where: { userId, projectId: { not: null }, OR: sharedKeys.map(k => ({ scopeKey: { endsWith: `:${k}` } })) },
      select: { id: true, scopeKey: true, project: { select: { id: true, name: true } } },
    }) : [],
  ]);
  const sharedBy = new Map(shared.map(r => [keyPart(r.scopeKey!), { id: r.id, title: r.title }]));
  return items.map(m => ({
    ...m,
    overrides: m.project && m.key ? sharedBy.get(m.key) ?? null : null,
    overriddenIn: !m.project && m.key
      ? local.filter(r => keyPart(r.scopeKey!) === m.key && r.project).map(r => ({ id: r.id, project: r.project! }))
      : [],
  }));
}

export type OverrideInput = { project: string; title: string | null; content: string; kind: string | null; tags: string[] | null; source: string | null };

/**
 * A project's own version of a shared memory: a memory in the project with the shared one's key (given one if it
 * has none), so that in this project lists and recall use it instead. Sending it again updates it.
 */
export async function overrideMemory(userId: string, sharedId: string, input: OverrideInput) {
  const shared = await db.brainMemory.findFirst({ where: { id: sharedId, userId }, select: { id: true, title: true, kind: true, tags: true, pinned: true, projectId: true, scopeKey: true, updatedAt: true } });
  if (!shared) throw notFound('Memory');
  if (shared.projectId) throw new BrainError(400, 'not_shared', 'Only a shared memory can have a project version. Edit this one instead.');
  let key = shared.scopeKey ? keyPart(shared.scopeKey) : null;
  if (!key) {
    const slug = fold(shared.title).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'rule';
    key = `${slug}-${shared.id.slice(-6)}`;
    // Giving it a key is no change to what it says: its updatedAt (and so its review state) stays.
    await db.brainMemory.update({ where: { id: shared.id }, data: { scopeKey: scopeKeyOf(null, key), updatedAt: shared.updatedAt } });
  }
  return saveMemory(userId, {
    project: input.project, key, title: input.title ?? shared.title, content: input.content,
    kind: input.kind ?? shared.kind, tags: input.tags ?? shared.tags, pinned: shared.pinned,
    session: null, source: input.source, links: [],
  });
}

/** The kinds and tags in use (most used first) and the count per project, for filters. */
export async function memoryFacets(userId: string) {
  const [kinds, tags, scopes, unreviewed, stale, superseded] = await Promise.all([
    db.brainMemory.groupBy({ by: ['kind'], where: { userId }, _count: { _all: true }, orderBy: { _count: { kind: 'desc' } }, take: 20 }),
    db.$queryRaw<{ tag: string; n: bigint }[]>`SELECT t AS tag, count(*) AS n FROM "BrainMemory", unnest(tags) t WHERE "userId" = ${userId} GROUP BY t ORDER BY n DESC, t LIMIT 30`,
    db.brainMemory.groupBy({ by: ['projectId'], where: { userId }, _count: { _all: true } }),
    db.brainMemory.count({ where: { AND: [{ userId }, reviewWhere.unreviewed(), reviewWhere.superseded('exclude')] } }),
    db.brainMemory.count({ where: { AND: [{ userId }, reviewWhere.stale(), reviewWhere.superseded('exclude')] } }),
    db.brainMemory.count({ where: { AND: [{ userId }, reviewWhere.superseded('only')] } }),
  ]);
  return {
    kinds: kinds.map(k => ({ kind: k.kind, count: k._count._all })),
    tags: tags.map(t => ({ tag: t.tag, count: Number(t.n) })),
    /** Memories per project id; the key "global" counts the shared ones. */
    scopes: Object.fromEntries(scopes.map(g => [g.projectId ?? 'global', g._count._all])) as Record<string, number>,
    /** For the "Cần xem" filters: tool-written and not looked over, untouched for long, replaced. */
    review: { unreviewed, stale, superseded },
  };
}

/**
 * Write a memory. With a key, writing the same key again (in the same project, or shared) updates that memory,
 * so an agent can keep one note per topic up to date instead of piling up copies.
 */
export async function saveMemory(userId: string, m: MemoryInput): Promise<{ memory: MemoryView; created: boolean }> {
  if (m.project) await ownProject(userId, m.project);
  if (m.links.length) await ownMemories(userId, m.links.map(l => l.other));
  const sessionId = m.project && m.session ? (await sessionIds(m.project, [m.session])).get(m.session)! : null;
  const scopeKey = m.key ? scopeKeyOf(m.project, m.key) : null;
  // An update changes what was sent and keeps the rest (an agent rewriting a pinned note does not unpin it).
  const data = {
    title: m.title, content: m.content,
    ...(m.kind !== null ? { kind: m.kind } : {}), ...(m.tags !== null ? { tags: m.tags } : {}), ...(m.pinned !== null ? { pinned: m.pinned } : {}),
    ...(m.source !== null ? { source: m.source } : {}), ...(sessionId ? { sessionId } : {}),
  };
  if (scopeKey) {
    const prior = await db.brainMemory.findUnique({ where: { userId_scopeKey: { userId, scopeKey } }, select: { id: true } });
    if (prior) {
      await db.brainMemory.update({ where: { id: prior.id }, data });
      if (m.links.length) await addMemoryLinks(userId, prior.id, m.links);
      const memory = await getMemory(userId, prior.id);
      liveMemory(userId, memory, false);
      return { memory, created: false };
    }
  }
  if (await db.brainMemory.count({ where: { userId } }) >= BRAIN_LIMITS.memories) {
    throw new BrainError(403, 'quota_exceeded', `You can keep at most ${BRAIN_LIMITS.memories} memories. Delete some first.`);
  }
  try {
    const row = await db.brainMemory.create({
      data: { kind: 'note', tags: [], pinned: false, ...data, userId, projectId: m.project, scopeKey }, select: memorySelect,
    });
    if (m.project) await db.brainProject.update({ where: { id: m.project }, data: { lastActiveAt: new Date() } });
    liveMemory(userId, memoryOut(row), true);
    if (m.links.length) {
      await addMemoryLinks(userId, row.id, m.links);
      return { memory: await getMemory(userId, row.id), created: true };
    }
    return { memory: memoryOut(row), created: true };
  } catch (e) {
    // Two writers with the same key at once: the second one updates what the first created.
    if (isUniqueViolation(e) && scopeKey) {
      const row = await db.brainMemory.update({ where: { userId_scopeKey: { userId, scopeKey } }, data, select: memorySelect });
      liveMemory(userId, memoryOut(row), false);
      return { memory: memoryOut(row), created: false };
    }
    throw e;
  }
}

async function ownMemory(userId: string, id: string) {
  const m = await db.brainMemory.findFirst({ where: { id, userId }, select: { id: true, projectId: true, scopeKey: true, sessionId: true } });
  if (!m) throw notFound('Memory');
  return m;
}

export async function getMemory(userId: string, id: string) {
  const m = await db.brainMemory.findFirst({ where: { id, userId }, select: memorySelect });
  if (!m) throw notFound('Memory');
  return memoryOut(m);
}

/** `byUser`: the change comes from the user's own page, which counts as looking it over. */
export async function updateMemory(userId: string, id: string, patch: MemoryPatch, opts: { byUser?: boolean } = {}) {
  const cur = await ownMemory(userId, id);
  const now = new Date();
  const data: Prisma.BrainMemoryUncheckedUpdateInput = {
    // Same instant for both, so the memory does not count as changed after the review.
    ...(opts.byUser ? { reviewedAt: now, updatedAt: now } : {}),
    ...(patch.title !== undefined ? { title: patch.title } : {}),
    ...(patch.content !== undefined ? { content: patch.content } : {}),
    ...(patch.kind !== undefined ? { kind: patch.kind } : {}),
    ...(patch.tags !== undefined ? { tags: patch.tags } : {}),
    ...(patch.pinned !== undefined ? { pinned: patch.pinned } : {}),
  };
  if (patch.project !== undefined && patch.project !== cur.projectId) {
    if (patch.project) await ownProject(userId, patch.project);
    // Moved to another project (or made shared): the session it came from stays behind, the key moves with it.
    data.projectId = patch.project;
    data.sessionId = null;
    if (cur.scopeKey) data.scopeKey = scopeKeyOf(patch.project, cur.scopeKey.slice(cur.scopeKey.indexOf(':') + 1));
  }
  try {
    const memory = memoryOut(await db.brainMemory.update({ where: { id: cur.id }, data, select: memorySelect }));
    liveMemory(userId, memory, false);
    return memory;
  } catch (e) {
    if (isUniqueViolation(e)) throw new BrainError(409, 'key_taken', 'The target project already has a memory with this key');
    throw e;
  }
}

/** "Đã xem": the user looked it over. Leaves updatedAt as it was. */
export async function markMemoryReviewed(userId: string, id: string) {
  const m = await db.brainMemory.findFirst({ where: { id, userId }, select: { id: true, updatedAt: true } });
  if (!m) throw notFound('Memory');
  await db.brainMemory.update({ where: { id: m.id }, data: { reviewedAt: new Date(), updatedAt: m.updatedAt } });
}

/**
 * The memories (in the same project, or shared) whose titles look like the same topic, to warn before adding a
 * near copy. `exclude`: the memory being edited.
 */
export async function findSimilarMemories(userId: string, title: string, project: string | null, exclude?: string) {
  const rows = await db.brainMemory.findMany({
    // A project memory is compared with that project's and the shared ones; a shared one with all of them, as it
    // applies everywhere.
    where: { userId, ...(project ? { OR: [{ projectId: null }, { projectId: project }] } : {}), linksIn: { none: { relation: 'supersedes' } } },
    select: { id: true, title: true, kind: true, projectId: true, project: { select: { name: true } } },
    take: BRAIN_LIMITS.memories,
  });
  return alike(title, rows, { exclude }).map(x => ({
    id: x.item.id, title: x.item.title, kind: x.item.kind, project: x.item.project?.name ?? null, score: Math.round(x.score * 100) / 100,
  }));
}

export type ReplaceInput = { title: string; content: string; kind: string | null; tags: string[] | null; source: string | null };

/**
 * Replace a memory with a newer one in one step: the new one takes the old one's project, key, pin and place in
 * decision trees (its "branch" links), keeps its reasons ("causes" links into it are copied), and is linked
 * "supersedes" to it. The old one stays, unpinned and without key, as history.
 */
export async function replaceMemory(userId: string, oldId: string, input: ReplaceInput, opts: { byUser?: boolean } = {}) {
  const old = await db.brainMemory.findFirst({
    where: { id: oldId, userId },
    select: { id: true, projectId: true, scopeKey: true, kind: true, tags: true, pinned: true, sessionId: true },
  });
  if (!old) throw notFound('Memory');
  // Replacing history would fork it: the newer version is the one to replace.
  if (await db.brainMemoryLink.count({ where: { toId: old.id, relation: 'supersedes' } })) {
    throw new BrainError(409, 'already_replaced', 'This memory was already replaced. Replace its newer version instead.');
  }
  if (await db.brainMemory.count({ where: { userId } }) >= BRAIN_LIMITS.memories) {
    throw new BrainError(403, 'quota_exceeded', `You can keep at most ${BRAIN_LIMITS.memories} memories. Delete some first.`);
  }
  const now = new Date();
  const id = await db.$transaction(async tx => {
    await tx.brainMemory.update({ where: { id: old.id }, data: { scopeKey: null, pinned: false } });
    const row = await tx.brainMemory.create({
      data: {
        userId, projectId: old.projectId, sessionId: old.sessionId, scopeKey: old.scopeKey,
        title: input.title, content: input.content, kind: input.kind ?? old.kind, tags: input.tags ?? old.tags, pinned: old.pinned,
        source: input.source, ...(opts.byUser ? { reviewedAt: now, updatedAt: now } : {}),
      },
      select: { id: true },
    });
    // Its place in decision trees moves to the new one; the reasons that led to the old one are kept for both.
    await tx.brainMemoryLink.updateMany({ where: { toId: old.id, relation: 'branch' }, data: { toId: row.id } });
    await tx.brainMemoryLink.updateMany({ where: { fromId: old.id, relation: 'branch' }, data: { fromId: row.id } });
    const causes = await tx.brainMemoryLink.findMany({ where: { toId: old.id, relation: 'causes' }, select: { fromId: true } });
    if (causes.length) await tx.brainMemoryLink.createMany({ data: causes.map(c => ({ userId, fromId: c.fromId, toId: row.id, relation: 'causes' })), skipDuplicates: true });
    await tx.brainMemoryLink.create({ data: { userId, fromId: row.id, toId: old.id, relation: 'supersedes' } });
    return row.id;
  });
  const memory = await getMemory(userId, id);
  liveMemory(userId, memory, true);
  emitBrain({ type: 'link', userId, from: id, to: old.id, relation: 'supersedes' });
  return memory;
}

export async function deleteMemory(userId: string, id: string) {
  const cur = await ownMemory(userId, id);
  await db.brainMemory.delete({ where: { id: cur.id } });
  emitBrain({ type: 'remove', userId, what: 'memory', id: cur.id, projectId: cur.projectId ?? undefined });
}

/* ── Memory links: why, what follows, what replaces, decision branches ── */

async function ownMemories(userId: string, ids: string[]) {
  const uniq = [...new Set(ids)];
  const n = await db.brainMemory.count({ where: { userId, id: { in: uniq } } });
  if (n !== uniq.length) throw notFound('Linked memory');
}

const linkSelect = { id: true, fromId: true, toId: true, relation: true, condition: true, createdAt: true } satisfies Prisma.BrainMemoryLinkSelect;
type LinkRow = Prisma.BrainMemoryLinkGetPayload<{ select: typeof linkSelect }>;
const linkOut = (l: LinkRow) => ({ id: l.id, from: l.fromId, to: l.toId, relation: l.relation as Relation, condition: l.condition, createdAt: l.createdAt });
export type MemoryLinkView = ReturnType<typeof linkOut>;

/**
 * Link `id` to other memories. Linking the same pair with the same relation again changes only the condition,
 * so an agent can resend its links. Returns the links as stored.
 */
export async function addMemoryLinks(userId: string, id: string, links: LinkInput[]) {
  await ownMemory(userId, id);
  if (links.some(l => l.other === id)) throw new BrainError(400, 'bad_request', 'A memory cannot link to itself');
  await ownMemories(userId, links.map(l => l.other));
  const have = await db.brainMemoryLink.count({ where: { userId } });
  if (have + links.length > BRAIN_LIMITS.memoryLinks) {
    throw new BrainError(403, 'quota_exceeded', `You can keep at most ${BRAIN_LIMITS.memoryLinks} memory links.`);
  }
  const out: MemoryLinkView[] = [];
  for (const l of links) {
    const [fromId, toId] = l.direction === 'out' ? [id, l.other] : [l.other, id];
    const row = await db.brainMemoryLink.upsert({
      where: { fromId_toId_relation: { fromId, toId, relation: l.relation } },
      create: { userId, fromId, toId, relation: l.relation, condition: l.condition },
      update: { condition: l.condition },
      select: linkSelect,
    });
    out.push(linkOut(row));
    emitBrain({ type: 'link', userId, from: fromId, to: toId, relation: l.relation });
  }
  return out;
}

export async function deleteMemoryLink(userId: string, id: string, linkId: string) {
  const r = await db.brainMemoryLink.deleteMany({ where: { id: linkId, userId, OR: [{ fromId: id }, { toId: id }] } });
  if (!r.count) throw notFound('Link');
}

const brief = { id: true, title: true, kind: true, pinned: true, projectId: true } satisfies Prisma.BrainMemorySelect;

/** A memory's links both ways, each with the memory at its other end. */
export async function memoryLinks(userId: string, id: string) {
  await ownMemory(userId, id);
  const [out, inn] = await Promise.all([
    db.brainMemoryLink.findMany({ where: { fromId: id }, orderBy: { createdAt: 'asc' }, select: { ...linkSelect, to: { select: brief } } }),
    db.brainMemoryLink.findMany({ where: { toId: id }, orderBy: { createdAt: 'asc' }, select: { ...linkSelect, from: { select: brief } } }),
  ]);
  return {
    out: out.map(l => ({ ...linkOut(l), memory: l.to })),
    in: inn.map(l => ({ ...linkOut(l), memory: l.from })),
  };
}

export type MemoryBrief = { id: string; title: string; kind: string; pinned: boolean; projectId: string | null };

/** Every memory and link of the user, for the graph algorithms (at most BRAIN_LIMITS.memories, so it fits). */
export async function loadMemoryGraph(userId: string) {
  const [rows, links, projects] = await Promise.all([
    db.brainMemory.findMany({ where: { userId }, select: { id: true, title: true, kind: true, tags: true, projectId: true, pinned: true, content: true, scopeKey: true } }),
    // In the order they were made, so a tree's branches keep their order (also when a replacement takes them over).
    db.brainMemoryLink.findMany({ where: { userId }, orderBy: { createdAt: 'asc' }, select: { fromId: true, toId: true, relation: true, condition: true } }),
    db.brainProject.findMany({ where: { userId }, select: { id: true, name: true } }),
  ]);
  const nodes: MemNode[] = rows;
  const memLinks: MemLink[] = links.map(l => ({ from: l.fromId, to: l.toId, relation: l.relation as Relation, condition: l.condition }));
  const keyOf = new Map(rows.filter(r => r.scopeKey).map(r => [r.id, keyPart(r.scopeKey!)]));
  return { nodes, links: memLinks, keyOf, byId: new Map(nodes.map(n => [n.id, n])), projectNames: new Map(projects.map(p => [p.id, p.name])) };
}
type MemoryGraph = Awaited<ReturnType<typeof loadMemoryGraph>>;

const briefOf = (g: MemoryGraph, id: string): MemoryBrief => {
  const n = g.byId.get(id)!;
  return { id: n.id, title: n.title, kind: n.kind, pinned: n.pinned, projectId: n.projectId };
};

/** A path's steps, with what each step is: a memory (title), a tag or a project (name). */
function describePath(g: MemoryGraph, path: PathStep[]) {
  return path.map(s => {
    if (s.id.startsWith('t:')) return { ...s, node: { type: 'tag' as const, label: `#${s.id.slice(2)}` } };
    if (s.id.startsWith('p:')) return { ...s, node: { type: 'project' as const, id: s.id.slice(2), label: g.projectNames.get(s.id.slice(2)) ?? 'Dự án' } };
    return { ...s, node: { type: 'memory' as const, ...briefOf(g, s.id), label: g.byId.get(s.id)!.title } };
  });
}
export type DescribedStep = ReturnType<typeof describePath>[number];

/**
 * Everything the memory page shows, from one load of the graph: the memory, its links, its trace, the decision
 * tree it starts (null without branches) and every memory as a pick list for new links and paths.
 */
export async function memoryDetail(userId: string, id: string) {
  const [one, links, g] = await Promise.all([getMemory(userId, id), memoryLinks(userId, id), loadMemoryGraph(userId)]);
  const [memory] = await withOverrides(userId, [one]);
  const t = trace(id, g.links);
  const dress = (n: TreeNode): BriefTree => ({
    memory: { ...briefOf(g, n.id), excerpt: g.byId.get(n.id)!.content.slice(0, 600) },
    branches: n.branches.map(b => ({ condition: b.condition, node: dress(b.node) })),
    ...(n.cycle ? { cycle: true } : {}),
  });
  const hasBranches = g.links.some(l => l.from === id && l.relation === 'branch');
  return {
    memory, links,
    trace: { why: t.why.map(s => ({ ...s, memory: briefOf(g, s.id) })), leadsTo: t.leadsTo.map(s => ({ ...s, memory: briefOf(g, s.id) })), current: t.current ? briefOf(g, t.current) : null },
    tree: hasBranches ? dress(decisionTree(id, g.links)) : null,
    options: g.nodes.map(n => ({ id: n.id, title: n.title, kind: n.kind, project: n.projectId ? g.projectNames.get(n.projectId) ?? null : null }))
      .sort((a, b) => a.title.localeCompare(b.title, 'vi')),
  };
}

/** Why a memory exists (back along causes/branches), what it led to, and what replaces it now. */
export async function traceMemory(userId: string, id: string) {
  await ownMemory(userId, id);
  const g = await loadMemoryGraph(userId);
  const t = trace(id, g.links);
  return {
    why: t.why.map(s => ({ ...s, memory: briefOf(g, s.id) })),
    leadsTo: t.leadsTo.map(s => ({ ...s, memory: briefOf(g, s.id) })),
    current: t.current ? briefOf(g, t.current) : null,
  };
}

export type BriefTree = { memory: MemoryBrief & { excerpt: string }; branches: { condition: string | null; node: BriefTree }[]; cycle?: boolean };

/** The decision tree that starts at `id`: its "branch" links, with conditions, recursively. */
export async function memoryTree(userId: string, id: string) {
  await ownMemory(userId, id);
  const g = await loadMemoryGraph(userId);
  const dress = (t: TreeNode): BriefTree => ({
    memory: { ...briefOf(g, t.id), excerpt: g.byId.get(t.id)!.content.slice(0, 600) },
    branches: t.branches.map(b => ({ condition: b.condition, node: dress(b.node) })),
    ...(t.cycle ? { cycle: true } : {}),
  });
  return dress(decisionTree(id, g.links));
}

/**
 * A decision tree as short text for a prompt (see treeOutline): the outline, what to fix in it (branches that
 * overlap, cases no branch takes…), and with `q` the walk for that case as the last line.
 */
export async function memoryTreeText(userId: string, id: string, opts: { q?: string; notes?: boolean; ids?: boolean } = {}) {
  const tree = await memoryTree(userId, id);
  const parts = [treeOutline(tree, { notes: opts.notes ?? true, ids: opts.ids ?? false })];
  const issues = checkTree(tree);
  if (issues.length) parts.push(['Cần xem lại trong cây (có thể chọn sai nhánh):', ...issues.map(i => `- Ở “${i.at}”: ${i.message}`)].join('\n'));
  if (opts.q) {
    const w = walkTree(tree, opts.q);
    let end = tree;
    for (const st of w.steps) end = end.branches[st.branch].node;
    const path = w.steps.map(st => st.condition ?? '(không điều kiện)').join(' → ');
    const rest = w.done ? '' : w.options.length ? ` (dừng: trường hợp chưa nói ${w.options.map(o => `“${o}”`).join(' hay ')})` : ' (dừng)';
    parts.push(`Trường hợp “${opts.q}”: ${path ? `${path} ⇒ ` : ''}${end.memory.title}${idTag(opts, end.memory.id)}${rest}`);
  }
  return { tree, issues, text: parts.join('\n\n') + '\n' };
}
const idTag = (opts: { ids?: boolean }, id: string) => (opts.ids ? ` [${id}]` : '');

/** The memories that start a decision tree (have branches, are no one's branch). */
export async function memoryTreeRoots(userId: string) {
  const g = await loadMemoryGraph(userId);
  return treeRoots(g.links).filter(id => g.byId.has(id)).map(id => briefOf(g, id));
}

/** The cheapest path between two memories: links first, then shared tags, then shared projects. null: none. */
export async function memoryPath(userId: string, from: string, to: string) {
  await Promise.all([ownMemory(userId, from), ownMemory(userId, to)]);
  const g = await loadMemoryGraph(userId);
  const path = shortestPath(buildAdjacency(g.nodes, g.links), from, to);
  return path ? describePath(g, path) : null;
}

/**
 * Answer a question from memory: the memories whose words match, and those linked to them (the reasons behind a
 * decision, what replaced it), each with the path that brought it in. `project` limits to it and shared ones.
 */
export async function recallMemories(userId: string, question: string, opts: { project?: string | null; limit?: number } = {}) {
  if (opts.project) await ownProject(userId, opts.project);
  const g = await loadMemoryGraph(userId);
  const limit = opts.limit ?? 12;
  // Ask for more than needed: copies of one memory in several projects fold into one answer below.
  // In a project, its own version of a shared memory (same key) answers in place of the shared one.
  const local = new Map<string, string>();
  if (opts.project) {
    const own = new Map(g.nodes.filter(n => n.projectId === opts.project && g.keyOf.has(n.id)).map(n => [g.keyOf.get(n.id)!, n.id]));
    for (const n of g.nodes) {
      const k = !n.projectId ? g.keyOf.get(n.id) : undefined;
      if (k && own.has(k)) local.set(n.id, own.get(k)!);
    }
  }
  const found = recall(question, g.nodes, g.links, { project: opts.project, limit: limit * 3 })
    .map(h => (local.has(h.id) ? { ...h, id: local.get(h.id)!, supersededBy: null } : h));
  const seen = new Map<string, { id: string; alsoIn: number }>();
  const ids = new Set<string>();
  const hits: (typeof found[number] & { alsoIn: number })[] = [];
  for (const h of found) {
    if (ids.has(h.id)) continue;
    ids.add(h.id);
    const n = g.byId.get(h.id)!;
    const sig = `${n.title}\u0000${n.content}`;
    const first = seen.get(sig);
    if (first) { first.alsoIn++; continue; }
    if (hits.length >= limit) continue;
    const hit = { ...h, alsoIn: 0 };
    seen.set(sig, hit);
    hits.push(hit);
  }
  if (!hits.length) return [];
  const rows = await db.brainMemory.findMany({ where: { userId, id: { in: hits.map(h => h.id) } }, select: memorySelect });
  const full = new Map((await withOverrides(userId, rows.map(memoryOut))).map(m => [m.id, m]));
  const isTree = (id: string) => g.links.some(l => l.from === id && l.relation === 'branch');
  // The top of the decision tree a memory is a branch of (following "branch" links up), or null.
  const treeRoot = (id: string) => {
    let at = id;
    const seen = new Set([id]);
    for (;;) {
      const up = g.links.find(l => l.to === at && l.relation === 'branch' && !seen.has(l.from));
      if (!up) return at === id ? null : briefOf(g, at);
      seen.add(up.from);
      at = up.from;
    }
  };
  return hits.filter(h => full.has(h.id)).map(h => ({
    memory: full.get(h.id)!, score: Math.round(h.score * 1000) / 1000, reason: h.reason,
    /** Other projects holding a memory with the same title and content (folded into this answer). */
    alsoIn: h.alsoIn,
    path: describePath(g, h.path), supersededBy: h.supersededBy ? briefOf(g, h.supersededBy) : null,
    /** It has branches: GET /memories/{id}/tree walks them. */
    tree: isTree(h.id),
    /** It is a branch of a larger decision tree: that tree's top, to walk from the start. */
    treeRoot: treeRoot(h.id),
  }));
}

/** File groups for the Files page, by content type. */
export const FILE_GROUPS = ['image', 'doc', 'data', 'other'] as const;
export type FileGroup = (typeof FILE_GROUPS)[number];
const DOC_MIMES = ['application/pdf', 'text/plain', 'text/markdown', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'];
const DATA_MIMES = ['text/csv', 'application/json', 'application/xml', 'text/xml', 'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'];
function groupWhere(g: FileGroup): Prisma.BrainFileWhereInput {
  if (g === 'image') return { mime: { startsWith: 'image/' } };
  if (g === 'doc') return { mime: { in: DOC_MIMES } };
  if (g === 'data') return { mime: { in: DATA_MIMES } };
  return { NOT: [{ mime: { startsWith: 'image/' } }, { mime: { in: [...DOC_MIMES, ...DATA_MIMES] } }] };
}

/** The caller's files across projects (the Files page), newest first, with their project. */
export async function listAllFiles(userId: string, q: ListQuery, filter: { group?: FileGroup; projectId?: string } = {}) {
  const where: Prisma.BrainFileWhereInput = {
    userId, ...(filter.projectId ? { projectId: filter.projectId } : {}), ...(filter.group ? groupWhere(filter.group) : {}),
    ...(q.q ? { name: { contains: q.q, mode: 'insensitive' } } : {}),
  };
  const [rows, groups] = await Promise.all([
    db.brainFile.findMany({
      where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: q.limit + 1, ...(q.cursor ? { cursor: { id: q.cursor }, skip: 1 } : {}),
      select: { ...fileSelect, project: { select: { id: true, name: true } } },
    }),
    Promise.all(FILE_GROUPS.map(g => db.brainFile.count({ where: { ...where, ...groupWhere(g) } }))),
  ]);
  return {
    ...page(rows, q.limit, f => ({ ...fileOut(f), project: f.project })),
    counts: Object.fromEntries(FILE_GROUPS.map((g, i) => [g, groups[i]])) as Record<FileGroup, number>,
  };
}

/** The sidebar of the Brain app: the latest projects, with whether their recent logs have errors. */
export async function sidebarData(userId: string) {
  const projects = await db.brainProject.findMany({
    where: { userId }, orderBy: [{ lastActiveAt: 'desc' }, { id: 'desc' }], take: 8,
    select: { id: true, name: true, lastActiveAt: true },
  });
  const since = new Date(Date.now() - 24 * 3600_000);
  const errors = projects.length
    ? await db.brainLog.groupBy({ by: ['projectId'], where: { projectId: { in: projects.map(p => p.id) }, level: 'ERROR', at: { gte: since } }, _count: { _all: true } })
    : [];
  const bad = new Set(errors.map(e => e.projectId));
  return projects.map(p => ({ id: p.id, name: p.name, error: bad.has(p.id) }));
}

/** One file of the caller's project, with where its bytes are (for the download route only). */
export async function getFile(userId: string, projectId: string, id: string) {
  const f = await db.brainFile.findFirst({ where: { id, projectId, userId }, select: { ...fileSelect, storageKey: true } });
  if (!f) throw notFound('File');
  return { file: fileOut(f), storageKey: f.storageKey };
}

export async function deleteFile(userId: string, projectId: string, id: string) {
  const f = await db.brainFile.findFirst({ where: { id, projectId, userId }, select: { id: true, storageKey: true } });
  if (!f) throw notFound('File');
  await db.brainFile.delete({ where: { id: f.id } });
  await dropStored([f.storageKey]);
}

/* ── Brain map ───────────────────────────────────────────────── */

/** Everything the brain map draws, as counts: projects, their newest sessions, record kinds, log sources, warnings. */
export async function graphData(userId: string) {
  const projects = await db.brainProject.findMany({
    where: { userId }, orderBy: { lastActiveAt: 'desc' }, take: BRAIN_LIMITS.projects,
    select: { id: true, name: true, status: true, lastActiveAt: true, _count: { select: { sessions: true, records: true, logs: true } } },
  });
  const ids = projects.map(p => p.id);
  const [sessions, kinds, sources, alerts, files, memories, memoryLinks] = await Promise.all([
    db.brainSession.findMany({
      where: { projectId: { in: ids } }, orderBy: { lastAt: 'desc' }, take: 1000,
      select: { projectId: true, key: true, title: true, lastAt: true, _count: { select: { records: true } } },
    }),
    db.brainRecord.groupBy({ by: ['projectId', 'kind'], where: { userId, kind: { not: null } }, _count: { _all: true } }),
    db.brainLog.groupBy({ by: ['projectId', 'source'], where: { userId, source: { not: null } }, _count: { _all: true } }),
    db.brainLog.groupBy({ by: ['projectId', 'level'], where: { userId, level: { in: ['WARN', 'ERROR'] } }, _count: { _all: true } }),
    db.brainFile.findMany({
      where: { userId, projectId: { in: ids } }, orderBy: { createdAt: 'desc' }, take: 1000,
      select: { id: true, projectId: true, name: true, size: true, mime: true, createdAt: true, session: { select: { key: true } } },
    }),
    db.brainMemory.findMany({
      where: { userId, projectId: { in: ids } }, orderBy: [{ pinned: 'desc' }, { updatedAt: 'desc' }], take: 1000,
      select: { id: true, projectId: true, title: true, kind: true, pinned: true, content: true, updatedAt: true },
    }),
    db.brainMemoryLink.findMany({ where: { userId }, take: 3000, select: { fromId: true, toId: true, relation: true, condition: true } }),
  ]);
  return {
    projects: projects.map(p => ({ id: p.id, name: p.name, status: p.status, lastActiveAt: p.lastActiveAt, ...p._count })),
    sessions: sessions.map(s => ({ projectId: s.projectId, key: s.key, title: s.title, lastAt: s.lastAt, records: s._count.records })),
    kinds: kinds.map(k => ({ projectId: k.projectId, kind: k.kind ?? '', count: k._count._all })),
    sources: sources.map(s => ({ projectId: s.projectId, source: s.source ?? '', count: s._count._all })),
    alerts: alerts.map(a => ({ projectId: a.projectId, level: a.level as 'WARN' | 'ERROR', count: a._count._all })),
    files: files.map(f => ({ id: f.id, projectId: f.projectId, session: f.session?.key ?? null, name: f.name, size: f.size, mime: f.mime, createdAt: f.createdAt })),
    memories: memories.map(m => ({
      id: m.id, projectId: m.projectId!, title: m.title, kind: m.kind, pinned: m.pinned, excerpt: m.content.slice(0, 240), updatedAt: m.updatedAt,
    })),
    memoryLinks: memoryLinks.map(l => ({ from: l.fromId, to: l.toId, relation: l.relation, condition: l.condition })),
  };
}

/* ── Session graph (one project, git-style) ──────────────────── */

/** The newest records, WARN/ERROR lines and the sessions they touch, for `buildTimeline()`. */
export async function timelineData(userId: string, projectId: string) {
  await ownProject(userId, projectId);
  const [records, alerts] = await Promise.all([
    db.brainRecord.findMany({
      where: { projectId }, orderBy: { createdAt: 'desc' }, take: 400,
      select: { id: true, kind: true, data: true, createdAt: true, session: { select: { key: true } } },
    }),
    db.brainLog.findMany({
      where: { projectId, level: { in: ['WARN', 'ERROR'] } }, orderBy: { at: 'desc' }, take: 80,
      select: { id: true, level: true, message: true, source: true, at: true, session: { select: { key: true } } },
    }),
  ]);
  // Sessions active inside the window (older ones have nothing to draw).
  const oldest = [...records.map(r => r.createdAt), ...alerts.map(a => a.at)].reduce<Date | null>((m, d) => (!m || d < m ? d : m), null);
  const sessions = await db.brainSession.findMany({
    where: { projectId, ...(oldest ? { lastAt: { gte: oldest } } : {}) }, orderBy: { lastAt: 'desc' }, take: 120,
    select: { key: true, title: true, startedAt: true, endedAt: true, lastAt: true },
  });
  return {
    sessions,
    records: records.map(r => ({ id: r.id, at: r.createdAt, session: r.session?.key ?? null, kind: r.kind, data: r.data as unknown })),
    alerts: alerts.map(a => ({ id: a.id, at: a.at, session: a.session?.key ?? null, level: a.level as 'WARN' | 'ERROR', message: a.message, source: a.source })),
  };
}
