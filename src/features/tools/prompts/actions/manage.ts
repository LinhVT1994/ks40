'use server';

import { revalidatePath } from 'next/cache';
import { ArticleStatus, NotificationType, type Prisma } from '@prisma/client';
import { auth } from '@/auth';
import { db } from '@/lib/db';
import { slugify } from '@/lib/slugify';
import { createNotificationAction } from '@/lib/notifications';
import { PROMPT_LIMITS, RESERVED_SLUGS } from '../lib/limits';
import { promptVariables } from '../lib/variables';
import { cleanTags } from '../lib/tags';

/*
 * Contributing to the prompt library, the way Shorts and glossary terms work: any signed-in member writes a prompt,
 * saves it as a draft or sends it for review; an admin publishes it or turns it down with a note. An admin's own
 * prompts publish straight away. Notifications reuse the article review types, as Shorts do.
 */

type Me = { id: string; name: string | null; isAdmin: boolean };
type Result = { success: true; id: string; slug: string } | { success: false; error: string };

/** The signed-in member, read from the database (the session's role may be stale); locked accounts can't post. */
async function requireMember(): Promise<Me> {
  const session = await auth();
  const id = session?.user?.id;
  if (!id) throw new Error('Unauthorized');
  const u = await db.user.findUnique({ where: { id }, select: { id: true, name: true, role: true, status: true } });
  if (!u || u.status !== 'ACTIVE') throw new Error('Unauthorized');
  return { id: u.id, name: u.name, isAdmin: u.role === 'ADMIN' };
}

async function requireAdmin(): Promise<Me> {
  const me = await requireMember();
  if (!me.isAdmin) throw new Error('Unauthorized');
  return me;
}

export type PromptFormData = {
  title: string;
  description: string;
  body: string;
  example?: string;
  whyItWorks?: string;
  taskId?: string | null;
  tags?: string[];
  topicId?: string | null;
  /** A member picks DRAFT or PENDING; an admin may pick any status. */
  status: ArticleStatus;
};

const LIST_SELECT = {
  id: true, slug: true, title: true, description: true, status: true, reviewNote: true, copyCount: true, createdAt: true, updatedAt: true,
  topic: { select: { label: true, color: true } },
  task: { select: { label: true } },
  tags: { select: { tag: { select: { name: true } } } },
  _count: { select: { likes: true } },
  author: { select: { id: true, name: true, username: true } },
} satisfies Prisma.PromptSelect;

export type PromptRow = Prisma.PromptGetPayload<{ select: typeof LIST_SELECT }>;

/** Every prompt, the ones waiting for review first. */
export async function getAdminPromptsAction(): Promise<PromptRow[]> {
  await requireAdmin();
  const rows = await db.prompt.findMany({ orderBy: { updatedAt: 'desc' }, select: LIST_SELECT });
  return [...rows.filter(r => r.status === ArticleStatus.PENDING), ...rows.filter(r => r.status !== ArticleStatus.PENDING)];
}

/** The signed-in member's own prompts. */
export async function getMyPromptsAction(): Promise<PromptRow[]> {
  const me = await requireMember();
  return db.prompt.findMany({ where: { authorId: me.id }, orderBy: { updatedAt: 'desc' }, select: LIST_SELECT });
}

/** A prompt to edit: any for an admin, only their own for a member. */
export async function getPromptForEditAction(id: string) {
  const me = await requireMember();
  return db.prompt.findFirst({
    where: me.isAdmin ? { id } : { id, authorId: me.id },
    select: {
      id: true, slug: true, title: true, description: true, body: true, example: true, whyItWorks: true, taskId: true, topicId: true, status: true, reviewNote: true,
      tags: { select: { tag: { select: { name: true } } } },
      author: { select: { id: true, name: true } },
    },
  });
}

/** The fields a prompt can be filed under: the enabled top-level topics. */
export async function getPromptTopicOptionsAction() {
  return db.topic.findMany({ where: { enabled: true, parentId: null }, select: { id: true, label: true }, orderBy: { order: 'asc' } });
}

/** The kinds of work a prompt can be filed under, as admins ordered them. */
export async function getPromptTaskOptionsAction() {
  return db.promptTask.findMany({ select: { id: true, label: true }, orderBy: [{ order: 'asc' }, { label: 'asc' }] });
}

/** Tag names already used on prompts and articles that start with what the writer is typing, for suggestions. */
export async function suggestPromptTagsAction(query: string): Promise<string[]> {
  const q = typeof query === 'string' ? query.replace(/^#+/, '').trim().slice(0, 30) : '';
  if (!q) return [];
  const rows = await db.tag.findMany({ where: { name: { startsWith: q, mode: 'insensitive' } }, select: { name: true }, orderBy: { name: 'asc' }, take: 8 });
  return rows.map(r => r.name);
}

async function uniqueSlug(title: string, exceptId?: string) {
  const base = (slugify(title) || 'prompt').slice(0, 80).replace(/-$/, '');
  for (let n = 1; ; n++) {
    const slug = n === 1 && !RESERVED_SLUGS.has(base) ? base : `${base}-${n}`;
    const taken = await db.prompt.findUnique({ where: { slug }, select: { id: true } });
    if (!taken || taken.id === exceptId) return slug;
  }
}

function revalidatePrompts(slug?: string) {
  revalidatePath('/tools/prompts');
  revalidatePath('/tools/prompts/mine');
  revalidatePath('/admin/prompts');
  if (slug) revalidatePath(`/tools/prompts/${slug}`);
}

function check(data: PromptFormData): string | null {
  const title = data.title?.trim() ?? '';
  const description = data.description?.trim() ?? '';
  const body = data.body?.trim() ?? '';
  const example = data.example?.trim() ?? '';
  if (!title) return 'Nhập tên cho prompt.';
  if (title.length > PROMPT_LIMITS.title) return `Tên tối đa ${PROMPT_LIMITS.title} ký tự.`;
  if (!description) return 'Viết một dòng mô tả prompt dùng để làm gì.';
  if (description.length > PROMPT_LIMITS.description) return `Mô tả tối đa ${PROMPT_LIMITS.description} ký tự.`;
  if (body.length < 20) return 'Nội dung prompt quá ngắn.';
  if (body.length > PROMPT_LIMITS.body) return `Nội dung prompt tối đa ${PROMPT_LIMITS.body} ký tự.`;
  if (example.length > PROMPT_LIMITS.example) return `Kết quả mẫu tối đa ${PROMPT_LIMITS.example} ký tự.`;
  if ((data.whyItWorks?.trim().length ?? 0) > PROMPT_LIMITS.whyItWorks) return `Phần “Vì sao hiệu quả” tối đa ${PROMPT_LIMITS.whyItWorks} ký tự.`;
  if (data.tags !== undefined && (!Array.isArray(data.tags) || data.tags.some(t => typeof t !== 'string'))) return 'Tag không hợp lệ.';
  if (promptVariables(body).some(v => v.length > 60)) return 'Tên chỗ trống {{...}} tối đa 60 ký tự.';
  if (!Object.values(ArticleStatus).includes(data.status)) return 'Trạng thái không hợp lệ.';
  return null;
}

export async function savePromptAction(data: PromptFormData, id?: string): Promise<Result> {
  let me: Me;
  try { me = await requireMember(); } catch { return { success: false, error: 'Vui lòng đăng nhập để đóng góp prompt.' }; }
  const invalid = check(data);
  if (invalid) return { success: false, error: invalid };

  // A member saves a draft or sends it for review; only an admin publishes or rejects.
  const status = me.isAdmin ? data.status : data.status === ArticleStatus.DRAFT ? ArticleStatus.DRAFT : ArticleStatus.PENDING;

  const old = id ? await db.prompt.findUnique({ where: { id }, select: { authorId: true, status: true, slug: true } }) : null;
  if (id && !old) return { success: false, error: 'Không tìm thấy prompt.' };
  if (old && !me.isAdmin && old.authorId !== me.id) return { success: false, error: 'Bạn chỉ sửa được prompt của mình.' };

  if (!me.isAdmin && status === ArticleStatus.PENDING && old?.status !== ArticleStatus.PENDING) {
    const waiting = await db.prompt.count({ where: { authorId: me.id, status: ArticleStatus.PENDING } });
    if (waiting >= PROMPT_LIMITS.pending) return { success: false, error: `Bạn đang có ${waiting} prompt chờ duyệt. Đợi admin duyệt bớt rồi gửi tiếp nhé.` };
  }

  const taskId = data.taskId || null;
  if (taskId && !(await db.promptTask.findUnique({ where: { id: taskId }, select: { id: true } }))) return { success: false, error: 'Loại công việc không còn nữa, chọn lại nhé.' };

  let topicId = data.topicId || null;
  if (topicId && !(await db.topic.findFirst({ where: { id: topicId, enabled: true }, select: { id: true } }))) topicId = null;

  const title = data.title.trim();
  const fields = {
    title,
    description: data.description.trim(),
    body: data.body.trim(),
    example: data.example?.trim() || null,
    whyItWorks: data.whyItWorks?.trim() || null,
    taskId,
    topicId,
    status,
    // Sending again, or publishing, clears an old rejection note.
    ...(status !== ArticleStatus.REJECTED ? { reviewNote: null } : {}),
  };
  // The slug stays once the prompt has been published, so its links keep working.
  const slug = old && old.status === ArticleStatus.PUBLISHED ? old.slug : await uniqueSlug(title, id);

  // Tags are the articles' Tag rows: an existing tag is reused (matched by slug), a new one is created.
  const tags = cleanTags(data.tags ?? []);
  const saved = await db.$transaction(async tx => {
    const tagIds: string[] = [];
    for (const t of tags) {
      const row = await tx.tag.findUnique({ where: { slug: t.slug }, select: { id: true } })
        ?? await tx.tag.findUnique({ where: { name: t.name }, select: { id: true } })
        ?? await tx.tag.create({ data: t, select: { id: true } });
      tagIds.push(row.id);
    }
    const p = old && id
      ? await tx.prompt.update({ where: { id }, data: { ...fields, slug }, select: { id: true, slug: true, authorId: true } })
      : await tx.prompt.create({ data: { ...fields, slug, authorId: me.id }, select: { id: true, slug: true, authorId: true } });
    await tx.promptTag.deleteMany({ where: { promptId: p.id } });
    if (tagIds.length) await tx.promptTag.createMany({ data: tagIds.map(tagId => ({ promptId: p.id, tagId })) });
    return p;
  });

  if (status === ArticleStatus.PENDING && old?.status !== ArticleStatus.PENDING) {
    const admins = await db.user.findMany({ where: { role: 'ADMIN' }, select: { id: true } });
    await Promise.allSettled(admins.map(a => createNotificationAction(a.id, NotificationType.ARTICLE_SUBMITTED, 'Prompt mới chờ duyệt', {
      message: `${me.name || 'Thành viên'} vừa gửi prompt "${title}".`, link: `/admin/prompts/${saved.id}/edit`,
    })));
  }
  if (status === ArticleStatus.PUBLISHED && old && old.status !== ArticleStatus.PUBLISHED && saved.authorId && saved.authorId !== me.id) {
    await createNotificationAction(saved.authorId, NotificationType.ARTICLE_APPROVED, `Prompt "${title}" đã được duyệt!`, {
      message: 'Prompt của bạn đã lên Thư viện Prompt.', link: `/tools/prompts/${saved.slug}`,
    }).catch(() => null);
  }

  revalidatePrompts(old?.slug !== saved.slug ? old?.slug : undefined);
  revalidatePrompts(saved.slug);
  return { success: true, id: saved.id, slug: saved.slug };
}

/** An admin turns down a member's prompt, saying why; the member can change it and send it again. */
export async function rejectPromptAction(id: string, note: string): Promise<Result> {
  try { await requireAdmin(); } catch { return { success: false, error: 'Bạn không có quyền.' }; }
  const reviewNote = note?.trim().slice(0, 500) || null;
  if (!reviewNote) return { success: false, error: 'Ghi lý do để người viết biết cần sửa gì.' };
  const p = await db.prompt.update({ where: { id }, data: { status: ArticleStatus.REJECTED, reviewNote }, select: { id: true, slug: true, title: true, authorId: true } }).catch(() => null);
  if (!p) return { success: false, error: 'Không tìm thấy prompt.' };
  if (p.authorId) {
    await createNotificationAction(p.authorId, NotificationType.ARTICLE_REJECTED, `Prompt "${p.title}" chưa được duyệt`, {
      message: reviewNote, link: `/tools/prompts/mine/${p.id}`,
    }).catch(() => null);
  }
  revalidatePrompts(p.slug);
  return { success: true, id: p.id, slug: p.slug };
}

export async function deletePromptAction(id: string): Promise<{ success: boolean; error?: string }> {
  let me: Me;
  try { me = await requireMember(); } catch { return { success: false, error: 'Bạn không có quyền.' }; }
  const p = await db.prompt.findFirst({ where: me.isAdmin ? { id } : { id, authorId: me.id }, select: { slug: true } });
  if (!p) return { success: false, error: 'Không tìm thấy prompt.' };
  await db.prompt.delete({ where: { id } });
  revalidatePrompts(p.slug);
  return { success: true };
}
