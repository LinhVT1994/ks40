import 'server-only';

import { ActivityType, type Prisma } from '@prisma/client';
import { db } from '@/lib/db';
import { logger } from '@/lib/logger';
import { buildAtlas } from '../lib/brainAtlas';

/*
 * Studio → Brain: what admins see of every user's Lenote Brain, and the trail it leaves.
 * The Brain store functions already take a user id, so the pages pass the user being looked at;
 * this module only adds what no single user needs: the list of everyone who uses Brain, and the log.
 */

const log = logger.child({ module: 'admin-brain' });

export type BrainUserRow = {
  id: string; name: string | null; email: string | null; image: string | null;
  projects: number; memories: number; records: number; recordBytes: number; logs: number; files: number; fileBytes: number;
  lastActiveAt: Date | null;
};

type Sum = { _count: { _all: number }; _sum?: { size: number | null } | null; _max?: Record<string, Date | null> | null };
const byUser = <T extends { userId: string }>(rows: T[]) => new Map(rows.map(r => [r.userId, r]));
const latest = (...ds: (Date | null | undefined)[]) => ds.reduce<Date | null>((a, d) => (d && (!a || d > a) ? d : a), null);

/** Everyone with Brain data, newest activity first, with their usage. `q` matches name or email. */
export async function brainUsers({ q, page = 1, limit = 25 }: { q?: string; page?: number; limit?: number }) {
  const [projects, memories, records, logs, files] = await Promise.all([
    db.brainProject.groupBy({ by: ['userId'], _count: { _all: true }, _max: { lastActiveAt: true } }),
    db.brainMemory.groupBy({ by: ['userId'], _count: { _all: true }, _max: { updatedAt: true } }),
    db.brainRecord.groupBy({ by: ['userId'], _count: { _all: true }, _sum: { size: true } }),
    db.brainLog.groupBy({ by: ['userId'], _count: { _all: true } }),
    db.brainFile.groupBy({ by: ['userId'], _count: { _all: true }, _sum: { size: true } }),
  ]);
  const p = byUser(projects), m = byUser(memories), r = byUser(records), l = byUser(logs), f = byUser(files);
  const ids = [...new Set([...p.keys(), ...m.keys()])];

  const term = q?.trim();
  const users = ids.length ? await db.user.findMany({
    where: {
      id: { in: ids },
      ...(term ? { OR: [{ name: { contains: term, mode: 'insensitive' } }, { email: { contains: term, mode: 'insensitive' } }] } : {}),
    },
    select: { id: true, name: true, email: true, image: true },
  }) : [];

  const count = (s: Sum | undefined) => s?._count._all ?? 0;
  const bytes = (s: Sum | undefined) => s?._sum?.size ?? 0;
  const rows: BrainUserRow[] = users.map(u => ({
    ...u,
    projects: count(p.get(u.id)), memories: count(m.get(u.id)),
    records: count(r.get(u.id)), recordBytes: bytes(r.get(u.id)),
    logs: count(l.get(u.id)), files: count(f.get(u.id)), fileBytes: bytes(f.get(u.id)),
    lastActiveAt: latest(p.get(u.id)?._max.lastActiveAt, m.get(u.id)?._max.updatedAt),
  })).sort((a, b) => (b.lastActiveAt?.getTime() ?? 0) - (a.lastActiveAt?.getTime() ?? 0));

  const totals = {
    users: ids.length,
    projects: projects.reduce((s, x) => s + x._count._all, 0),
    memories: memories.reduce((s, x) => s + x._count._all, 0),
    records: records.reduce((s, x) => s + x._count._all, 0),
    bytes: records.reduce((s, x) => s + (x._sum.size ?? 0), 0) + files.reduce((s, x) => s + (x._sum.size ?? 0), 0),
  };
  const pages = Math.max(1, Math.ceil(rows.length / limit));
  return { users: rows.slice((page - 1) * limit, page * limit), total: rows.length, pages, totals };
}

/** The account whose Brain is being looked at, or null. */
export function brainOwner(userId: string) {
  return db.user.findUnique({ where: { id: userId }, select: { id: true, name: true, email: true, image: true, role: true, status: true } });
}

export type BrainAccess = {
  admin: { id: string; name?: string | null };
  /** Whose Brain; none for a view across every user (the atlas). */
  owner?: { id: string; name: string | null; email?: string | null };
  /** "view" for opening a page; anything else (delete-project, edit-memory, download…) is a change or a copy. */
  action: string;
  /** What was touched, in words: “dự án Revit”, “memory Quy ước commit”. */
  what: string;
  link: string;
  detail?: Prisma.InputJsonObject;
};

/** Views of the same page by the same admin within this window count once, so reloading does not flood the log. */
const VIEW_WINDOW_MS = 10 * 60_000;

const VERB: Record<string, string> = {
  view: 'đã xem', download: 'đã tải', edit: 'đã sửa', delete: 'đã xoá',
};

/**
 * Write the trail in the Activity log: who looked at or changed whose Brain, and what.
 * Never fails the page: a log that cannot be written is reported, the request goes on.
 */
export async function logBrainAccess(a: BrainAccess) {
  try {
    if (a.action === 'view') {
      const recent = await db.activity.findFirst({
        where: { type: ActivityType.BRAIN_ADMIN_ACCESS, actorId: a.admin.id, link: a.link, createdAt: { gte: new Date(Date.now() - VIEW_WINDOW_MS) } },
        select: { id: true },
      });
      if (recent) return;
    }
    const verb = VERB[a.action.split('-')[0]] ?? a.action;
    const owner = a.owner ? a.owner.name || a.owner.email || a.owner.id : null;
    await db.activity.create({
      data: {
        type: ActivityType.BRAIN_ADMIN_ACCESS,
        actorId: a.admin.id,
        link: a.link,
        message: owner ? `**${a.admin.name ?? 'Admin'}** ${verb} ${a.what} trong Brain của **${owner}**.` : `**${a.admin.name ?? 'Admin'}** ${verb} ${a.what}.`,
        metadata: { action: a.action, ...(a.owner ? { ownerId: a.owner.id } : {}), ...(a.detail ?? {}) },
      },
    });
  } catch (err) {
    log.error({ err, action: a.action, ownerId: a.owner?.id }, 'Could not log admin Brain access');
  }
}

/** How many rows the atlas reads at most, whole system / one user. Past these the map leaves the oldest out. */
const ATLAS_READ = { all: { sessions: 30_000, memories: 20_000, links: 20_000 }, one: { sessions: 5_000, memories: 5_000, links: 10_000 } };

/**
 * Everything the brain atlas draws (see lib/brainAtlas.ts), for every user or one. Counts and titles only:
 * no record data, log text or memory content leaves the database here.
 */
export async function atlasData(userId?: string) {
  const read = userId ? ATLAS_READ.one : ATLAS_READ.all;
  const own = userId ? { userId } : {};
  const since = new Date(Date.now() - 24 * 3600_000);
  const [projects, sessions, memories, links, kinds, sources, errors] = await Promise.all([
    db.brainProject.findMany({
      where: own, orderBy: { lastActiveAt: 'desc' },
      select: { id: true, userId: true, name: true, status: true, lastActiveAt: true, _count: { select: { sessions: true, records: true, logs: true } } },
    }),
    db.brainSession.findMany({
      where: userId ? { project: { userId } } : {}, orderBy: { lastAt: 'desc' }, take: read.sessions,
      select: { projectId: true, key: true, title: true, _count: { select: { records: true } } },
    }),
    db.brainMemory.findMany({
      where: { ...own, linksIn: { none: { relation: 'supersedes' } } }, orderBy: [{ pinned: 'desc' }, { updatedAt: 'desc' }], take: read.memories,
      select: { id: true, userId: true, projectId: true, title: true, kind: true, pinned: true, tags: true },
    }),
    db.brainMemoryLink.findMany({ where: userId ? { userId } : {}, take: read.links, select: { fromId: true, toId: true, relation: true } }),
    db.brainRecord.groupBy({ by: ['projectId', 'kind'], where: { ...own, kind: { not: null } }, _count: { _all: true } }),
    db.brainLog.groupBy({ by: ['projectId', 'source'], where: { ...own, source: { not: null } }, _count: { _all: true } }),
    db.brainLog.groupBy({ by: ['projectId'], where: { ...own, level: 'ERROR', at: { gte: since } }, _count: { _all: true } }),
  ]);
  const ids = [...new Set([...projects.map(p => p.userId), ...memories.map(m => m.userId)])];
  const users = ids.length ? await db.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, email: true } }) : [];
  const errorsOf = new Map(errors.map(e => [e.projectId, e._count._all]));
  return {
    users,
    projects: projects.map(p => ({
      id: p.id, userId: p.userId, name: p.name, status: p.status, records: p._count.records, sessions: p._count.sessions, logs: p._count.logs,
      errors: errorsOf.get(p.id) ?? 0, lastActiveAt: p.lastActiveAt.getTime(),
    })),
    sessions: sessions.map(s => ({ projectId: s.projectId, key: s.key, title: s.title, records: s._count.records })),
    memories,
    memoryLinks: links.map(l => ({ from: l.fromId, to: l.toId, relation: l.relation })),
    kinds: kinds.map(k => ({ projectId: k.projectId, kind: k.kind!, count: k._count._all })),
    sources: sources.map(k => ({ projectId: k.projectId, source: k.source!, count: k._count._all })),
  };
}

/** The atlas ready to draw, and how long the server took (shown on the page). One user gets more detail. */
export async function loadAtlas(userId?: string) {
  const t0 = performance.now();
  const atlas = buildAtlas(await atlasData(userId), userId ? { sessionsPerProject: 60, memoriesPerProject: 200 } : {});
  return { atlas, ms: Math.round(performance.now() - t0) };
}
