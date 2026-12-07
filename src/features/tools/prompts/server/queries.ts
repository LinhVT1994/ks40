import { ArticleStatus, type Prisma } from '@prisma/client';
import { db } from '@/lib/db';

/* Reads for the prompt library pages. Only published prompts are ever served here. */

const tagsSelect = { select: { tag: { select: { name: true, slug: true } } }, orderBy: { tag: { name: 'asc' } } } as const;

const summarySelect = {
  id: true, slug: true, title: true, description: true, copyCount: true,
  topic: { select: { id: true, slug: true, label: true, color: true } },
  task: { select: { slug: true, label: true } },
  tags: tagsSelect,
  author: { select: { id: true, name: true, username: true, image: true } },
  _count: { select: { likes: true } },
} satisfies Prisma.PromptSelect;

export type PromptSummary = Prisma.PromptGetPayload<{ select: typeof summarySelect }>;

export async function listPrompts(opts: { search?: string; topic?: string; task?: string; tag?: string; page?: number; limit?: number } = {}) {
  const limit = opts.limit ?? 24;
  const page = Math.max(1, opts.page ?? 1);
  const search = opts.search?.trim();
  const where: Prisma.PromptWhereInput = {
    status: ArticleStatus.PUBLISHED,
    ...(opts.topic ? { topic: { slug: opts.topic } } : {}),
    ...(opts.task ? { task: { slug: opts.task } } : {}),
    ...(opts.tag ? { tags: { some: { tag: { slug: opts.tag } } } } : {}),
    ...(search ? { OR: [
      { title: { contains: search, mode: 'insensitive' } },
      { description: { contains: search, mode: 'insensitive' } },
      { tags: { some: { tag: { name: { contains: search, mode: 'insensitive' } } } } },
    ] } : {}),
  };
  const [prompts, total] = await Promise.all([
    db.prompt.findMany({ where, select: summarySelect, orderBy: [{ copyCount: 'desc' }, { createdAt: 'desc' }], skip: (page - 1) * limit, take: limit }),
    db.prompt.count({ where }),
  ]);
  return { prompts, total, totalPages: Math.max(1, Math.ceil(total / limit)) };
}

/** The topics that have at least one published prompt, for the filter chips. */
export async function promptTopics() {
  return db.topic.findMany({
    where: { enabled: true, prompts: { some: { status: ArticleStatus.PUBLISHED } } },
    select: { id: true, slug: true, label: true, color: true },
    orderBy: { order: 'asc' },
  });
}

/** The kinds of work that have at least one published prompt, for the filter chips. */
export async function promptTasks() {
  return db.promptTask.findMany({
    where: { prompts: { some: { status: ArticleStatus.PUBLISHED } } },
    select: { slug: true, label: true },
    orderBy: [{ order: 'asc' }, { label: 'asc' }],
  });
}

/** The tag a list is filtered by, to name it on the page. */
export async function findTag(slug: string) {
  return slug ? db.tag.findUnique({ where: { slug }, select: { name: true, slug: true } }) : null;
}

/** The tags most used on published prompts. */
export async function popularPromptTags(take = 12) {
  const rows = await db.tag.findMany({
    where: { prompts: { some: { prompt: { status: ArticleStatus.PUBLISHED } } } },
    select: { name: true, slug: true, _count: { select: { prompts: { where: { prompt: { status: ArticleStatus.PUBLISHED } } } } } },
  });
  return rows.sort((a, b) => b._count.prompts - a._count.prompts || a.name.localeCompare(b.name)).slice(0, take).map(({ name, slug }) => ({ name, slug }));
}

export async function getPromptBySlug(slug: string) {
  const prompt = await db.prompt.findUnique({
    where: { slug },
    include: {
      topic: { select: { id: true, slug: true, label: true, color: true } },
      task: { select: { slug: true, label: true } },
      tags: tagsSelect,
      author: { select: { id: true, name: true, username: true, image: true } },
      _count: { select: { likes: true } },
    },
  });
  return prompt?.status === ArticleStatus.PUBLISHED ? prompt : null;
}

/** A member's published prompts, for their profile. */
export async function promptsByAuthor(authorId: string) {
  return db.prompt.findMany({
    where: { status: ArticleStatus.PUBLISHED, authorId },
    select: summarySelect, orderBy: [{ copyCount: 'desc' }, { createdAt: 'desc' }],
  });
}

/** Whether a member has liked a prompt. */
export async function isPromptLiked(promptId: string, userId: string | undefined) {
  if (!userId) return false;
  return !!(await db.promptLike.findUnique({ where: { userId_promptId: { userId, promptId } }, select: { userId: true } }));
}

export async function relatedPrompts(prompt: { id: string; topicId: string | null }, take = 4) {
  if (!prompt.topicId) return [];
  return db.prompt.findMany({
    where: { status: ArticleStatus.PUBLISHED, topicId: prompt.topicId, id: { not: prompt.id } },
    select: summarySelect, orderBy: { copyCount: 'desc' }, take,
  });
}
