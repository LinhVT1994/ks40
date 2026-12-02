import 'server-only';

import type { ArticleStatus } from '@prisma/client';
import { db } from '@/lib/db';
import { SITE_URL } from '@/lib/seo';
import { createDraft, submitForReview, updateDraft } from '@/features/member/server/articles';
import { baseSlug, parseArticleFields, readTimeOf } from '../lib/article-input';
import { ToolInputError, optInt, optString, reqString, text, type Tool } from './protocol';
import type { Viewer } from './auth';
import { articleUrl, day } from './format';

/* Tools for a signed-in caller: their account and their own articles. Writing needs a writer account and a key allowed to write. */

const STATUS_LABEL: Record<ArticleStatus, string> = {
  DRAFT: 'Bản nháp',
  PENDING: 'Chờ duyệt',
  REJECTED: 'Bị từ chối',
  PUBLISHED: 'Đã đăng',
  SCHEDULED: 'Hẹn giờ đăng',
};
const editUrl = (id: string) => `${SITE_URL}/write/${id}`;
const ROLE_LABEL: Record<string, string> = { ADMIN: 'Quản trị viên', PREMIUM: 'Hội viên Premium', MEMBER: 'Hội viên' };

async function ownArticle(viewer: Viewer, id: string) {
  const a = await db.article.findUnique({
    where: { id },
    select: {
      id: true, slug: true, title: true, summary: true, content: true, status: true, audience: true, rejectionReason: true,
      authorId: true, updatedAt: true, publishedAt: true, topic: { select: { label: true, slug: true } }, tags: { select: { tag: { select: { name: true } } } },
    },
  });
  if (!a || a.authorId !== viewer.id) throw new ToolInputError(`Không có bài viết "${id}" của bạn. Dùng list_my_articles để lấy id.`);
  return a;
}

async function topicId(slug: string) {
  const t = await db.topic.findFirst({ where: { slug, enabled: true }, select: { id: true } });
  if (!t) throw new ToolInputError(`Không có chủ đề "${slug}". Dùng list_topics để xem slug.`);
  return t.id;
}

async function uniqueSlug(title: string) {
  const base = baseSlug(title);
  const taken = new Set((await db.article.findMany({ where: { slug: { startsWith: base } }, select: { slug: true } })).map(a => a.slug));
  if (!taken.has(base)) return base;
  for (let n = 2; ; n++) if (!taken.has(`${base}-${n}`)) return `${base}-${n}`;
}

const articleSchema = {
  title: { type: 'string', description: 'Tiêu đề, 5–200 ký tự.' },
  content: { type: 'string', description: 'Nội dung Markdown (## tiêu đề mục, danh sách, ```code```...). Không lặp lại tiêu đề bài ở đầu.' },
  topic: { type: 'string', description: 'Slug chủ đề, lấy từ list_topics (nên chọn chủ đề con).' },
  summary: { type: 'string', description: 'Tóm tắt 1–2 câu, tối đa 500 ký tự.' },
  tags: { type: 'array', items: { type: 'string' }, maxItems: 10, description: 'Tối đa 10 thẻ.' },
};

export function accountTools(viewer: Viewer): Tool[] {
  const canWrite = viewer.isWriter && viewer.keyCanWrite;

  const me: Tool = {
    name: 'get_my_account',
    title: 'Tài khoản của tôi',
    description: 'Tài khoản Lenote đang kết nối: tên, vai trò và quyền (đọc bài nào, có được viết bài qua MCP không).',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    async run() {
      const write = canWrite
        ? 'Có: tạo bản nháp, sửa và gửi duyệt bài của mình. Bài chỉ lên trang sau khi quản trị viên duyệt.'
        : viewer.isWriter
          ? 'Không: khóa/kết nối này chỉ được đọc. Tạo khóa mới có quyền viết trong Cài đặt → MCP & API.'
          : 'Không: tài khoản chưa được cấp quyền viết bài.';
      return text([
        `- Tên: ${viewer.name ?? ''}${viewer.username ? ` (@${viewer.username})` : ''}`,
        `- Vai trò: ${ROLE_LABEL[viewer.role] ?? viewer.role}`,
        `- Viết bài qua MCP: ${write}`,
        `- Trang cá nhân: ${SITE_URL}/@${viewer.username || viewer.id}`,
      ].join('\n'));
    },
  };

  const listMine: Tool = {
    name: 'list_my_articles',
    title: 'Bài viết của tôi',
    description: 'Bài viết của tài khoản đang kết nối, gồm cả bản nháp, bài chờ duyệt và bị từ chối (kèm lý do). Trả về id để dùng với get_my_article, update_article_draft, submit_article.',
    inputSchema: {
      type: 'object',
      properties: {
        status: { type: 'string', enum: Object.keys(STATUS_LABEL), description: 'Lọc theo trạng thái.' },
        limit: { type: 'integer', minimum: 1, maximum: 50, default: 20 },
      },
      additionalProperties: false,
    },
    async run(args) {
      const status = optString(args, 'status', 20);
      if (status && !(status in STATUS_LABEL)) throw new ToolInputError(`Trạng thái không hợp lệ: ${status}.`);
      const rows = await db.article.findMany({
        where: { authorId: viewer.id, ...(status && { status: status as ArticleStatus }) },
        orderBy: { updatedAt: 'desc' },
        take: optInt(args, 'limit', 1, 50, 20),
        select: { id: true, slug: true, title: true, status: true, updatedAt: true, rejectionReason: true, topic: { select: { label: true } } },
      });
      if (rows.length === 0) return text(status ? `Không có bài nào ở trạng thái ${STATUS_LABEL[status as ArticleStatus]}.` : 'Bạn chưa có bài viết nào.');
      return text(rows.map((a, i) => [
        `${i + 1}. ${a.title}`,
        `   id: ${a.id} · ${STATUS_LABEL[a.status]} · ${a.topic.label} · sửa lần cuối ${day(a.updatedAt)}`,
        a.status === 'REJECTED' && a.rejectionReason ? `   Lý do từ chối: ${a.rejectionReason}` : '',
        `   ${a.status === 'PUBLISHED' ? articleUrl(a.slug) : editUrl(a.id)}`,
      ].filter(Boolean).join('\n')).join('\n\n'));
    },
  };

  const getMine: Tool = {
    name: 'get_my_article',
    title: 'Xem bài của tôi',
    description: 'Toàn văn một bài của bạn theo id, kể cả bản nháp và bài chờ duyệt, để đọc lại hoặc sửa.',
    inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'], additionalProperties: false },
    async run(args) {
      const a = await ownArticle(viewer, reqString(args, 'id', 50));
      return text([
        `# ${a.title}`, '',
        `- id: ${a.id}`,
        `- Trạng thái: ${STATUS_LABEL[a.status]}${a.status === 'REJECTED' && a.rejectionReason ? ` (lý do: ${a.rejectionReason})` : ''}`,
        `- Chủ đề: ${a.topic.label} (slug: ${a.topic.slug})`,
        a.tags.length ? `- Thẻ: ${a.tags.map(t => t.tag.name).join(', ')}` : null,
        `- ${a.status === 'PUBLISHED' ? `URL: ${articleUrl(a.slug)}` : `Sửa trên web: ${editUrl(a.id)}`}`,
        a.summary ? `\n## Tóm tắt\n\n${a.summary}` : null,
        `\n## Nội dung\n\n${a.content}`,
      ].filter(l => l !== null).join('\n'));
    },
  };

  if (!canWrite) return [me, listMine, getMine];

  const create: Tool = {
    name: 'create_article_draft',
    title: 'Tạo bản nháp',
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
    description: 'Tạo bài viết mới ở dạng bản nháp (chưa ai thấy). Xem lại rồi dùng submit_article để gửi quản trị viên duyệt; bài chỉ lên trang sau khi được duyệt.',
    inputSchema: { type: 'object', properties: articleSchema, required: ['title', 'content', 'topic'], additionalProperties: false },
    async run(args) {
      const parsed = parseArticleFields(args, true);
      if (!parsed.ok) throw new ToolInputError(parsed.error);
      const f = parsed.fields as Required<Pick<typeof parsed.fields, 'title' | 'content' | 'topic'>> & typeof parsed.fields;
      const res = await createDraft(viewer, {
        title: f.title, content: f.content, summary: f.summary, tags: f.tags,
        topicId: await topicId(f.topic), slug: await uniqueSlug(f.title), readTime: readTimeOf(f.content),
      });
      if (!res.success) throw new ToolInputError(res.error);
      return text(`Đã tạo bản nháp "${f.title}".\n- id: ${res.id}\n- Xem và sửa trên web: ${editUrl(res.id)}\n\nKhi sẵn sàng, gọi submit_article với id này để gửi duyệt.`);
    },
  };

  const update: Tool = {
    name: 'update_article_draft',
    title: 'Sửa bản nháp',
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true },
    description: 'Sửa bài chưa được duyệt của bạn (bản nháp, chờ duyệt hoặc bị từ chối). Chỉ gửi các trường cần đổi; "tags" sẽ thay toàn bộ thẻ cũ.',
    inputSchema: { type: 'object', properties: { id: { type: 'string' }, ...articleSchema }, required: ['id'], additionalProperties: false },
    async run(args) {
      const a = await ownArticle(viewer, reqString(args, 'id', 50));
      if (a.status === 'PUBLISHED' || a.status === 'SCHEDULED') throw new ToolInputError('Bài đã được duyệt, không sửa qua MCP được. Liên hệ quản trị viên.');
      const parsed = parseArticleFields({ ...args, id: undefined }, false);
      if (!parsed.ok) throw new ToolInputError(parsed.error);
      const f = parsed.fields;
      const res = await updateDraft(viewer, a.id, {
        ...(f.title !== undefined && { title: f.title }),
        ...(f.summary !== undefined && { summary: f.summary }),
        ...(f.content !== undefined && { content: f.content, readTime: readTimeOf(f.content) }),
        ...(f.tags !== undefined && { tags: f.tags }),
        ...(f.topic !== undefined && { topicId: await topicId(f.topic) }),
      });
      if (!res.success) throw new ToolInputError(res.error);
      return text(`Đã cập nhật "${f.title ?? a.title}" (${Object.keys(f).join(', ')}).${a.status === 'PENDING' ? ' Bài vẫn đang chờ duyệt.' : ''}\n${editUrl(a.id)}`);
    },
  };

  const submit: Tool = {
    name: 'submit_article',
    title: 'Gửi duyệt',
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
    description: 'Gửi bản nháp (hoặc bài bị từ chối đã sửa) cho quản trị viên duyệt. Chỉ gọi khi người dùng đã đồng ý gửi.',
    inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'], additionalProperties: false },
    async run(args) {
      const a = await ownArticle(viewer, reqString(args, 'id', 50));
      const res = await submitForReview(viewer, a.id);
      if (!res.success) throw new ToolInputError(res.error);
      return text(`Đã gửi "${a.title}" cho quản trị viên duyệt. Bạn sẽ nhận thông báo khi bài được duyệt hoặc cần sửa.`);
    },
  };

  return [me, listMine, getMine, create, update, submit];
}
