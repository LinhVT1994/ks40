import 'server-only';

import type { ArticleStatus } from '@prisma/client';
import { db } from '@/lib/db';
import { SITE_URL } from '@/lib/seo';
import { createDraft, publishOwnArticle, submitForReview, updateArticleSeo, updateDraft } from '@/features/member/server/articles';
import { baseSlug, parseArticleFields, readTimeOf } from '../lib/article-input';
import { isValidSlug, keywordCheck, parseSeoFields, seoCheck, seoReport, seoScore, type SeoFields } from '../lib/seo';
import { imageUrl } from './ui';
import { ToolInputError, optInt, optString, reqString, text, type Tool } from './protocol';
import type { Viewer } from './auth';
import { articleUrl, day } from './format';
import { card } from './tools';
import { signEditorToken } from './editor-token';
import { analyticsTool } from './analytics-tool';
import { notesTool } from './notes-tool';
import { imageTools } from './image-tools';
import { ARTICLE_UI, ARTICLE_VIEW_SCHEMA, type ArticleCard, type ArticleView } from './ui';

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

const withView = (view: ArticleView, body: string) => ({ ...text(body), structuredContent: view });

async function ownArticle(viewer: Viewer, id: string) {
  const a = await db.article.findUnique({
    where: { id },
    select: {
      id: true, slug: true, title: true, summary: true, content: true, status: true, audience: true, rejectionReason: true,
      authorId: true, updatedAt: true, publishedAt: true, readTime: true, thumbnail: true, cover: true, topic: { select: { label: true, slug: true } }, tags: { select: { tag: { select: { name: true } } } },
    },
  });
  if (!a || a.authorId !== viewer.id) throw new ToolInputError(`Không có bài viết "${id}" của bạn. Dùng list_my_articles để lấy id.`);
  return a;
}

/** The preview card of one of the viewer's own articles: drafts link to the editor. */
function mineCard(viewer: Viewer, a: Omit<Parameters<typeof card>[0], 'author'> & {
  id: string; status: ArticleStatus; rejectionReason: string | null; tags?: { tag: { name: string } }[];
}): ArticleCard {
  return {
    ...card({ ...a, author: { name: viewer.name } }, true),
    url: a.status === 'PUBLISHED' ? articleUrl(a.slug) : editUrl(a.id),
    id: a.id, status: STATUS_LABEL[a.status],
    editable: viewer.isWriter && viewer.keyCanWrite && a.status !== 'PUBLISHED' && a.status !== 'SCHEDULED',
    // A writer's published article opens its analytics in the view.
    analytics: viewer.isWriter && a.status === 'PUBLISHED',
    // The review bar's button: an admin publishes, other writers send for review.
    publishable: viewer.role === 'ADMIN' && viewer.isWriter && viewer.keyCanWrite && a.status !== 'PUBLISHED' && a.status !== 'SCHEDULED',
    note: a.status === 'REJECTED' ? a.rejectionReason : null,
    ...(a.tags && { tags: a.tags.map(t => t.tag.name) }),
  };
}

/** One of the viewer's own articles, whatever its status, with its full text: for the view's read_article. */
export async function readMine(viewer: Viewer, id: string) {
  const a = await ownArticle(viewer, id);
  return { card: mineCard(viewer, a), content: a.content };
}

async function topicId(slug: string) {
  const t = await db.topic.findFirst({ where: { slug, enabled: true }, select: { id: true } });
  if (!t) throw new ToolInputError(`Không có chủ đề "${slug}". Dùng list_topics để xem slug.`);
  return t.id;
}

/** The SEO check for an article as it is now stored. */
async function seoOf(id: string) {
  const a = await db.article.findUnique({
    where: { id },
    select: {
      title: true, slug: true, summary: true, content: true, thumbnail: true, cover: true,
      seoTitle: true, seoDescription: true, canonicalUrl: true, ogImage: true, tags: { select: { tag: { select: { name: true } } } },
    },
  });
  return a ? seoReport({ ...a, tags: a.tags.map(t => t.tag.name) }, articleUrl(a.slug)) : '';
}

function seoArgs(args: Record<string, unknown>): SeoFields {
  const r = parseSeoFields(args);
  if (!r.ok) throw new ToolInputError(r.error);
  return r.fields;
}

/** A slug the author chose: well-formed and not used by another article. */
async function chosenSlug(raw: unknown, exceptId?: string) {
  if (typeof raw !== 'string' || !isValidSlug(raw.trim())) {
    throw new ToolInputError('"slug" phải là 3–80 ký tự a-z, 0-9 nối bằng "-" (không dấu), ví dụ "revit-api-cho-nguoi-moi".');
  }
  const slug = raw.trim();
  const taken = await db.article.findUnique({ where: { slug }, select: { id: true } });
  if (taken && taken.id !== exceptId) throw new ToolInputError(`Slug "${slug}" đã có bài khác dùng. Chọn slug khác.`);
  return slug;
}

async function uniqueSlug(title: string) {
  const base = baseSlug(title);
  const taken = new Set((await db.article.findMany({ where: { slug: { startsWith: base } }, select: { slug: true } })).map(a => a.slug));
  if (!taken.has(base)) return base;
  for (let n = 2; ; n++) if (!taken.has(`${base}-${n}`)) return `${base}-${n}`;
}

const seoSchema = {
  seo_title: { type: 'string', description: 'Tùy chọn: <title> và tiêu đề khi chia sẻ, nếu muốn khác tiêu đề bài (≤ 60 ký tự, không cần thêm "| Lenote"). Chuỗi rỗng = dùng tiêu đề bài.' },
  seo_description: { type: 'string', description: 'Tùy chọn: meta description và mô tả khi chia sẻ, nếu muốn khác summary (110–160 ký tự). Chuỗi rỗng = dùng summary.' },
  canonical_url: { type: 'string', description: 'Tùy chọn: URL https gốc nếu bài đã đăng ở nơi khác trước (Google sẽ tính cho bản gốc). Bỏ trống với bài viết mới.' },
  og_image: { type: 'string', description: 'Tùy chọn: ảnh khi chia sẻ (Open Graph/Twitter), URL https, nên 1200×630. Chuỗi rỗng = dùng ảnh bìa hoặc ảnh tạo tự động.' },
};

const articleSchema = {
  title: { type: 'string', description: 'Tiêu đề, nên 30–65 ký tự và chứa từ khóa chính (đây là <title> trên Google).' },
  slug: { type: 'string', description: 'Đường dẫn bài, không dấu, 3–8 từ chứa từ khóa, ví dụ "revit-api-cho-nguoi-moi". Bỏ trống để tạo từ tiêu đề.' },
  content: { type: 'string', description: 'Nội dung Markdown (## tiêu đề mục, danh sách, ```code```...). Không lặp lại tiêu đề bài ở đầu.' },
  topic: { type: 'string', description: 'Slug chủ đề, lấy từ list_topics (nên chọn chủ đề con).' },
  summary: { type: 'string', description: 'Meta description trên Google: 110–160 ký tự, có từ khóa chính, nói rõ người đọc được gì.' },
  tags: { type: 'array', items: { type: 'string' }, maxItems: 10, description: '3–8 thẻ sát nội dung.' },
};

export function accountTools(viewer: Viewer): Tool[] {
  const canWrite = viewer.isWriter && viewer.keyCanWrite;
  const canPublish = canWrite && viewer.role === 'ADMIN';
  // SEO overrides are set by admins only: other writers neither see nor can send the fields.
  const isAdmin = viewer.role === 'ADMIN';
  const draftSchema = isAdmin ? { ...articleSchema, ...seoSchema } : articleSchema;
  const seoFrom = (args: Record<string, unknown>): SeoFields => (isAdmin ? seoArgs(args) : {});

  const me: Tool = {
    name: 'get_my_account',
    title: 'Tài khoản của tôi',
    description: 'Tài khoản Lenote đang kết nối: tên, vai trò và quyền (đọc bài nào, có được viết bài qua MCP không).',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    async run() {
      const write = canPublish
        ? 'Có, và đăng thẳng: là quản trị viên nên publish_article đăng bài ngay, không cần duyệt.'
        : canWrite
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
    ui: ARTICLE_UI,
    outputSchema: ARTICLE_VIEW_SCHEMA,
    description: 'Bài viết của tài khoản đang kết nối, gồm cả bản nháp, bài chờ duyệt và bị từ chối (kèm lý do). Trả về id để dùng với get_my_article, update_article_draft, submit_article.',
    inputSchema: {
      type: 'object',
      properties: {
        status: { type: 'string', enum: Object.keys(STATUS_LABEL), description: 'Lọc theo trạng thái.' },
        limit: { type: 'integer', minimum: 1, maximum: 50, default: 20 },
        page: { type: 'integer', minimum: 1, default: 1, description: 'Trang (mỗi trang `limit` bài).' },
      },
      additionalProperties: false,
    },
    async run(args) {
      const status = optString(args, 'status', 20);
      if (status && !(status in STATUS_LABEL)) throw new ToolInputError(`Trạng thái không hợp lệ: ${status}.`);
      const limit = optInt(args, 'limit', 1, 50, 20);
      const page = optInt(args, 'page', 1, 1000, 1);
      const where = { authorId: viewer.id, ...(status && { status: status as ArticleStatus }) };
      const total = await db.article.count({ where });
      const pages = Math.max(1, Math.ceil(total / limit));
      const rows = await db.article.findMany({
        where,
        orderBy: { updatedAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        select: {
          id: true, slug: true, title: true, status: true, updatedAt: true, rejectionReason: true, topic: { select: { label: true } },
          summary: true, audience: true, publishedAt: true, readTime: true, thumbnail: true, cover: true,
        },
      });
      const view: ArticleView = {
        kind: 'articles', query: null, heading: 'Bài viết của tôi', articles: rows.map(a => mineCard(viewer, a)),
        paging: { tool: 'list_my_articles', args: { ...(status && { status }), limit }, page, pages, total },
      };
      if (rows.length === 0) return withView(view, status ? `Không có bài nào ở trạng thái ${STATUS_LABEL[status as ArticleStatus]}.` : 'Bạn chưa có bài viết nào.');
      const more = pages > 1 ? `\n\nTrang ${page}/${pages} (${total} bài)${page < pages ? `. Xem tiếp: page=${page + 1}` : ''}.` : '';
      return withView(view, rows.map((a, i) => [
        `${(page - 1) * limit + i + 1}. ${a.title}`,
        `   id: ${a.id} · ${STATUS_LABEL[a.status]} · ${a.topic.label} · sửa lần cuối ${day(a.updatedAt)}`,
        a.status === 'REJECTED' && a.rejectionReason ? `   Lý do từ chối: ${a.rejectionReason}` : '',
        `   ${a.status === 'PUBLISHED' ? articleUrl(a.slug) : editUrl(a.id)}`,
      ].filter(Boolean).join('\n')).join('\n\n') + more);
    },
  };

  const getMine: Tool = {
    name: 'get_my_article',
    title: 'Xem bài của tôi',
    ui: ARTICLE_UI,
    outputSchema: ARTICLE_VIEW_SCHEMA,
    description: 'Toàn văn một bài của bạn theo id, kể cả bản nháp và bài chờ duyệt, để đọc lại hoặc sửa.',
    inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'], additionalProperties: false },
    async run(args) {
      const a = await ownArticle(viewer, reqString(args, 'id', 50));
      return withView({ kind: 'article', article: mineCard(viewer, a) }, [
        `# ${a.title}`, '',
        `- id: ${a.id}`,
        `- Trạng thái: ${STATUS_LABEL[a.status]}${a.status === 'REJECTED' && a.rejectionReason ? ` (lý do: ${a.rejectionReason})` : ''}`,
        `- Chủ đề: ${a.topic.label} (slug: ${a.topic.slug})`,
        a.tags.length ? `- Thẻ: ${a.tags.map(t => t.tag.name).join(', ')}` : null,
        `- ${a.status === 'PUBLISHED' ? `URL: ${articleUrl(a.slug)}` : `Sửa trên web: ${editUrl(a.id)}`}`,
        a.summary ? `\n## Tóm tắt\n\n${a.summary}` : null,
        `- Slug: ${a.slug}`,
        `\n${await seoOf(a.id)}`,
        `\n## Nội dung\n\n${a.content}`,
      ].filter(l => l !== null).join('\n'));
    },
  };

  // The caller's own notebook, for everyone signed in; a writer's analytics too.
  const stats = [notesTool(viewer), ...(viewer.isWriter ? [analyticsTool(viewer)] : [])];
  if (!canWrite) return [me, listMine, getMine, ...stats];

  // The view's SEO screen for one of the viewer's own articles: what Google and share cards show, the score and what to fix.
  const seoView: Tool = {
    name: 'get_article_seo',
    title: 'Xem SEO trong khung xem trước',
    ui: ARTICLE_UI,
    appOnly: true,
    description: 'Chỉ dành cho khung xem trước của Lenote: kiểm tra SEO một bài của bạn để hiển thị. Không dùng để trả lời người dùng; kết quả SEO đã có trong create_article_draft và update_article_draft.',
    inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'], additionalProperties: false },
    async run(args) {
      const { id } = await ownArticle(viewer, reqString(args, 'id', 50));
      const a = await db.article.findUnique({
        where: { id },
        select: {
          title: true, slug: true, summary: true, content: true, thumbnail: true, cover: true, focusKeyword: true,
          seoTitle: true, seoDescription: true, canonicalUrl: true, ogImage: true, tags: { select: { tag: { select: { name: true } } } },
        },
      });
      if (!a) throw new ToolInputError('Không tìm thấy bài.');
      const input = { ...a, tags: a.tags.map(t => t.tag.name) };
      const issues = seoCheck(input);
      const keyword = a.focusKeyword ? keywordCheck(a.focusKeyword, input) : { checks: [], count: 0, density: 0 };
      const url = articleUrl(a.slug);
      const seo = {
        title: `${a.seoTitle ?? a.title} | Lenote`,
        description: a.seoDescription ?? a.summary ?? '',
        url,
        canonical: a.canonicalUrl ?? url,
        image: imageUrl(a.ogImage ?? a.thumbnail ?? a.cover),
        score: seoScore(issues, keyword),
        issues,
        keyword: a.focusKeyword ? { phrase: a.focusKeyword, checks: keyword.checks } : null,
        canEdit: isAdmin,
      };
      return { ...text(seoReport(input, url)), structuredContent: { kind: 'seo', seo } };
    },
  };

  // The view's "Sửa ngay tại đây": a short-lived link to Lenote's own editor for this one draft, to frame in Claude.
  const openEditor: Tool = {
    name: 'open_editor',
    title: 'Mở trình soạn Lenote trong khung xem trước',
    ui: ARTICLE_UI,
    appOnly: true,
    outputSchema: { type: 'object', properties: { url: { type: 'string' }, expiresAt: { type: 'string' } }, required: ['url', 'expiresAt'] },
    description: 'Chỉ dành cho khung xem trước của Lenote: tạo link tạm để mở trình soạn bài của Lenote cho một bản nháp của bạn. Không dùng để trả lời người dùng.',
    inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'], additionalProperties: false },
    async run(args) {
      const a = await ownArticle(viewer, reqString(args, 'id', 50));
      if (a.status === 'PUBLISHED' || a.status === 'SCHEDULED') throw new ToolInputError('Bài đã được duyệt, không sửa ở đây được.');
      const { token, expiresAt } = signEditorToken(viewer.id, a.id);
      const url = `${SITE_URL}/embed/editor/${a.id}#t=${token}`;
      return { ...text('Đã mở trình soạn trong khung xem trước.'), structuredContent: { url, expiresAt: expiresAt.toISOString() } };
    },
  };

  const create: Tool = {
    name: 'create_article_draft',
    title: 'Tạo bản nháp',
    ui: ARTICLE_UI,
    outputSchema: ARTICLE_VIEW_SCHEMA,
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
    description: canPublish
      ? 'Tạo bài viết mới ở dạng bản nháp (chưa ai thấy). Dùng khi người dùng nhờ viết bài về một chủ đề: viết trọn bài rồi gọi tool này, khung xem trước hiện toàn văn để họ duyệt và tự bấm Đăng; nếu họ yêu cầu sửa, dùng update_article_draft. Chỉ gọi publish_article khi họ bảo bạn đăng.'
      : 'Tạo bài viết mới ở dạng bản nháp (chưa ai thấy). Dùng khi người dùng nhờ viết bài về một chủ đề: viết trọn bài rồi gọi tool này, khung xem trước hiện toàn văn để họ duyệt và tự bấm Gửi duyệt; nếu họ yêu cầu sửa, dùng update_article_draft. Bài chỉ lên trang sau khi quản trị viên duyệt.',
    inputSchema: { type: 'object', properties: draftSchema, required: ['title', 'content', 'topic'], additionalProperties: false },
    async run(args) {
      const parsed = parseArticleFields(args, true);
      if (!parsed.ok) throw new ToolInputError(parsed.error);
      const f = parsed.fields as Required<Pick<typeof parsed.fields, 'title' | 'content' | 'topic'>> & typeof parsed.fields;
      const seo = seoFrom(args);
      const res = await createDraft(viewer, {
        ...seo,
        title: f.title, content: f.content, summary: f.summary, tags: f.tags,
        topicId: await topicId(f.topic), slug: args.slug ? await chosenSlug(args.slug) : await uniqueSlug(f.title), readTime: readTimeOf(f.content),
      });
      if (!res.success) throw new ToolInputError(res.error);
      const next = `Người dùng đang xem toàn văn trong khung: họ tự bấm ${canPublish ? 'Đăng bài' : 'Gửi duyệt'} khi ổn, hoặc nói cần sửa gì (khi đó gọi update_article_draft với id này). Đừng tự ${canPublish ? 'đăng' : 'gửi duyệt'}.`;
      return withView({ kind: 'article', article: (await readMine(viewer, res.id)).card },
        `Đã tạo bản nháp "${f.title}".\n- id: ${res.id}\n- Xem và sửa trên web: ${editUrl(res.id)}\n- Người dùng cũng sửa được ngay trong khung xem trước; nếu họ sửa, bạn sẽ được báo.\n\n${await seoOf(res.id)}\n\n${next}`);
    },
  };

  const update: Tool = {
    name: 'update_article_draft',
    title: 'Sửa bản nháp',
    ui: ARTICLE_UI,
    outputSchema: ARTICLE_VIEW_SCHEMA,
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true },
    description: 'Sửa bài chưa được duyệt của bạn (bản nháp, chờ duyệt hoặc bị từ chối). Chỉ gửi các trường cần đổi; "tags" sẽ thay toàn bộ thẻ cũ.',
    inputSchema: { type: 'object', properties: { id: { type: 'string' }, ...draftSchema }, required: ['id'], additionalProperties: false },
    async run(args) {
      const a = await ownArticle(viewer, reqString(args, 'id', 50));
      if (a.status === 'PUBLISHED' || a.status === 'SCHEDULED') throw new ToolInputError('Bài đã được duyệt, không sửa qua MCP được. Liên hệ quản trị viên.');
      const newSlug = args.slug !== undefined && args.slug !== a.slug ? await chosenSlug(args.slug, a.id) : undefined;
      const seo = seoFrom(args);
      const parsed = parseArticleFields({ ...args, id: undefined }, false);
      const onlyOther = !parsed.ok && parsed.error === 'Không có gì để cập nhật.' && (newSlug || Object.keys(seo).length > 0);
      if (!parsed.ok && !onlyOther) throw new ToolInputError(parsed.error);
      const f = parsed.ok ? parsed.fields : {};
      const res = await updateDraft(viewer, a.id, {
        ...seo,
        ...(newSlug && { slug: newSlug }),
        ...(f.title !== undefined && { title: f.title }),
        ...(f.summary !== undefined && { summary: f.summary }),
        ...(f.content !== undefined && { content: f.content, readTime: readTimeOf(f.content) }),
        ...(f.tags !== undefined && { tags: f.tags }),
        ...(f.topic !== undefined && { topicId: await topicId(f.topic) }),
      });
      if (!res.success) throw new ToolInputError(res.error);
      const changed = [...Object.keys(f), ...(newSlug ? ['slug'] : []), ...Object.keys(seo)].join(', ');
      return withView({ kind: 'article', article: (await readMine(viewer, a.id)).card }, `Đã cập nhật "${f.title ?? a.title}" (${changed}).${a.status === 'PENDING' ? ' Bài vẫn đang chờ duyệt.' : ''}\n${editUrl(a.id)}\n\n${await seoOf(a.id)}`);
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
      return text(`Đã gửi "${a.title}" cho quản trị viên duyệt. Bạn sẽ nhận thông báo khi bài được duyệt hoặc cần sửa.\n\n${await seoOf(a.id)}`);
    },
  };

  const updateSeo: Tool = {
    name: 'update_article_seo',
    title: 'Sửa SEO bài viết',
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true },
    description: 'Chỉ quản trị viên: sửa phần SEO của một bài của bạn, kể cả bài đã đăng: seo_title, seo_description (meta description), canonical_url, og_image (ảnh chia sẻ) và summary. Không đụng nội dung. Trả về bản xem trước trên Google.',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string' }, summary: articleSchema.summary, ...seoSchema },
      required: ['id'],
      additionalProperties: false,
    },
    async run(args) {
      const a = await ownArticle(viewer, reqString(args, 'id', 50));
      const seo = seoFrom(args);
      let summary: string | undefined;
      if (args.summary !== undefined) {
        const r = parseArticleFields({ summary: args.summary }, false);
        if (!r.ok) throw new ToolInputError(r.error);
        summary = r.fields.summary;
      }
      if (Object.keys(seo).length === 0 && summary === undefined) throw new ToolInputError('Không có gì để cập nhật.');
      const res = await updateArticleSeo({ ...viewer, isAdmin }, a.id, { ...seo, ...(summary !== undefined && { summary }) });
      if (!res.success) throw new ToolInputError(res.error);
      return text(`Đã cập nhật SEO cho "${a.title}".\n\n${await seoOf(a.id)}`);
    },
  };

  const images = canWrite ? imageTools(viewer) : [];
  const views = viewer.isWriter ? [seoView] : [];

  if (!canPublish) return [me, listMine, getMine, ...stats, openEditor, ...views, create, update, ...images, submit];

  const publish: Tool = {
    name: 'publish_article',
    title: 'Đăng bài ngay',
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
    description: 'Chỉ quản trị viên: đăng ngay một bài của bạn (bản nháp, chờ duyệt hoặc bị từ chối), không qua duyệt. Người theo dõi sẽ được báo. Sửa hết mục [Cần sửa] trong kiểm tra SEO trước, và chỉ gọi khi người dùng đã đồng ý đăng.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string' },
        audience: { type: 'string', enum: ['PUBLIC', 'MEMBERS', 'PREMIUM'], description: 'Ai được đọc toàn văn: PUBLIC = mọi người, MEMBERS = hội viên (mặc định của bài mới), PREMIUM = hội viên Premium. Bỏ trống để giữ nguyên.' },
      },
      required: ['id'],
      additionalProperties: false,
    },
    async run(args) {
      const a = await ownArticle(viewer, reqString(args, 'id', 50));
      const audience = optString(args, 'audience', 10);
      if (audience && !['PUBLIC', 'MEMBERS', 'PREMIUM'].includes(audience)) throw new ToolInputError(`audience không hợp lệ: ${audience}.`);
      const res = await publishOwnArticle(viewer, a.id, audience as 'PUBLIC' | 'MEMBERS' | 'PREMIUM' | undefined);
      if (!res.success) throw new ToolInputError(res.error);
      return text(`Đã đăng "${a.title}".\n${articleUrl(res.slug ?? a.slug)}\n\n${await seoOf(a.id)}`);
    },
  };

  return [me, listMine, getMine, ...stats, openEditor, ...views, create, update, ...images, updateSeo, submit, publish];
}
