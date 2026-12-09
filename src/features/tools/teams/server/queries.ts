import { ArticleStatus, type Prisma } from '@prisma/client';
import { db } from '@/lib/db';

/* Reads for the AI team pages. Only published teams are ever served here. */

const summarySelect = {
  id: true, slug: true, name: true, description: true, outcome: true, copyCount: true,
  topic: { select: { id: true, slug: true, label: true, color: true } },
  members: { select: { name: true }, orderBy: { order: 'asc' } },
  author: { select: { id: true, name: true, username: true, image: true } },
} satisfies Prisma.AiTeamSelect;

export type TeamSummary = Prisma.AiTeamGetPayload<{ select: typeof summarySelect }>;

export async function listTeams(opts: { search?: string; topic?: string; page?: number; limit?: number } = {}) {
  const limit = opts.limit ?? 24;
  const page = Math.max(1, opts.page ?? 1);
  const search = opts.search?.trim();
  const where: Prisma.AiTeamWhereInput = {
    status: ArticleStatus.PUBLISHED,
    ...(opts.topic ? { topic: { slug: opts.topic } } : {}),
    ...(search ? { OR: [
      { name: { contains: search, mode: 'insensitive' } },
      { description: { contains: search, mode: 'insensitive' } },
      { members: { some: { name: { contains: search, mode: 'insensitive' } } } },
    ] } : {}),
  };
  const [teams, total] = await Promise.all([
    db.aiTeam.findMany({ where, select: summarySelect, orderBy: [{ copyCount: 'desc' }, { createdAt: 'desc' }], skip: (page - 1) * limit, take: limit }),
    db.aiTeam.count({ where }),
  ]);
  return { teams, total, totalPages: Math.max(1, Math.ceil(total / limit)) };
}

/** The topics that have at least one published team, for the filter chips. */
export async function teamTopics() {
  return db.topic.findMany({
    where: { enabled: true, aiTeams: { some: { status: ArticleStatus.PUBLISHED } } },
    select: { id: true, slug: true, label: true, color: true },
    orderBy: { order: 'asc' },
  });
}

export async function getTeamBySlug(slug: string) {
  const team = await db.aiTeam.findUnique({
    where: { slug },
    include: {
      topic: { select: { id: true, slug: true, label: true, color: true } },
      author: { select: { id: true, name: true, username: true, image: true } },
      members: { select: { id: true, name: true, role: true, prompt: true, handoff: true, posX: true, posY: true }, orderBy: { order: 'asc' } },
    },
  });
  return team?.status === ArticleStatus.PUBLISHED ? team : null;
}

export async function relatedTeams(team: { id: string; topicId: string | null }, take = 3) {
  if (!team.topicId) return [];
  return db.aiTeam.findMany({
    where: { status: ArticleStatus.PUBLISHED, topicId: team.topicId, id: { not: team.id } },
    select: summarySelect, orderBy: { copyCount: 'desc' }, take,
  });
}
