import 'server-only';

import { db } from '@/lib/db';
import { CommentStatus, type ArticleAudience } from '@prisma/client';
import { deleteManagedComment, listArticleComments, listManagedComments, MAX_COMMENT_LENGTH, postComment, setCommentStatus, type ModerationScope, type ThreadComment } from '@/features/articles/server/comments';
import { SITE_URL } from '@/lib/seo';
import { ToolInputError, optInt, reqString, optString, slugFrom, text, type Tool } from './protocol';
import type { Viewer } from './auth';
import { articleUrl } from './format';
import { imageUrl, ARTICLE_UI } from './ui';
import { readableAudiences } from './access';

/*
 * An article's comments in Claude: read them (list_comments) and, signed in, comment or reply
 * (post_comment). Same rules as the site: you see and join the discussion of articles you may read.
 */

type ViewComment = {
  id: string; author: string; username: string | null; content: string; images: string[]; createdAt: string;
  likes: number; mine: boolean; replies: ViewComment[];
};
export type CommentsView = {
  kind: 'comments';
  article: { id: string; slug: string; title: string; url: string };
  total: number;
  /** The caller may post here (signed in, with a key allowed to write). */
  canPost: boolean;
  me: string | null;
  comments: ViewComment[];
  /** The caller may moderate this article's comments (its author or an admin). */
  canModerate?: boolean;
};

type Filter = 'all' | 'visible' | 'hidden' | 'spam';
export type CommentAdminView = {
  kind: 'comment-admin';
  admin: boolean;
  filter: Filter; search: string; sort: 'newest' | 'oldest';
  /** Comments grouped by article, with each article's count in this filter. */
  group: boolean; perArticle: Record<string, number>;
  article: { id: string; title: string } | null;
  page: number; pages: number; total: number;
  counts: { all: number; visible: number; hidden: number; spam: number };
  comments: {
    id: string; content: string; images: string[]; status: Filter; createdAt: string; author: string; mine: boolean;
    article: { id: string; title: string; url: string; image: string | null }; replies: number; likes: number;
  }[];
  url: string;
};

const shape = (c: ThreadComment, viewer: Viewer | null): ViewComment => ({
  id: c.id, author: c.author.name ?? 'Ẩn danh', username: c.author.username, content: c.content,
  images: c.images.map(imageUrl).filter((u): u is string => !!u), createdAt: c.createdAt.toISOString(),
  likes: c.likeCount, mine: !!viewer && c.author.id === viewer.id, replies: c.replies.map(r => shape(r, viewer)),
});

/** A published article the caller may read in full, by slug, URL or id. */
async function readableArticle(viewer: Viewer | null, ref: string) {
  const audiences = readableAudiences(viewer?.role);
  const slug = slugFrom(ref, 'article');
  const a = await db.article.findFirst({
    where: { OR: [{ slug }, { id: ref }], status: 'PUBLISHED', publishedAt: { lte: new Date() } },
    select: { id: true, slug: true, title: true, audience: true },
  });
  if (!a) throw new ToolInputError(`Không tìm thấy bài viết "${ref}". Dùng search_articles để tìm slug đúng.`);
  if (!audiences.includes(a.audience)) throw new ToolInputError(`Bình luận của bài này chỉ dành cho người đọc được bài. Đọc tại ${articleUrl(a.slug)}`);
  return a;
}

const ago = (iso: string) => {
  const m = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  return m < 1 ? 'vừa xong' : m < 60 ? `${m} phút trước` : m < 1440 ? `${Math.floor(m / 60)} giờ trước` : `${Math.floor(m / 1440)} ngày trước`;
};

async function commentsResult(viewer: Viewer | null, a: { id: string; slug: string; title: string }, lead = '') {
  const thread = (await listArticleComments(a.id)).map(c => shape(c, viewer));
  const total = thread.reduce((n, c) => n + 1 + c.replies.length, 0);
  const view: CommentsView = {
    kind: 'comments', article: { ...a, url: articleUrl(a.slug) }, total,
    canPost: !!viewer && viewer.keyCanWrite, me: viewer?.name ?? null, comments: thread,
    canModerate: !!viewer && viewer.keyCanWrite && (viewer.role === 'ADMIN' || (viewer.isWriter && (await db.article.count({ where: { id: a.id, authorId: viewer.id } })) > 0)),
  };
  const lines = thread.flatMap(c => [
    `- [${c.id}] ${c.author} (${ago(c.createdAt)}${c.likes ? `, ${c.likes} thích` : ''}): ${c.content}`,
    ...c.replies.map(r => `  - [${r.id}] ${r.author} (${ago(r.createdAt)}): ${r.content}`),
  ]);
  const body = `${lead}# Bình luận: ${a.title}\n${total} bình luận · ${articleUrl(a.slug)}\n\n${lines.join('\n') || 'Chưa có bình luận nào.'}`;
  return { ...text(body), structuredContent: view };
}

export const listCommentsTool = (viewer: Viewer | null): Tool => ({
  name: 'list_comments',
  title: 'Xem bình luận',
  ui: ARTICLE_UI,
  outputSchema: { type: 'object', properties: { kind: { type: 'string', enum: ['comments'] } }, required: ['kind'] },
  description: 'Bình luận của một bài viết đã đăng (mới nhất trước, kèm các trả lời), với id từng bình luận để trả lời bằng post_comment.',
  inputSchema: {
    type: 'object',
    properties: { article: { type: 'string', description: 'Slug, URL hoặc id của bài.' } },
    required: ['article'],
    additionalProperties: false,
  },
  async run(args) {
    return commentsResult(viewer, await readableArticle(viewer, reqString(args, 'article', 400)));
  },
});

export const postCommentTool = (viewer: Viewer): Tool => ({
  name: 'post_comment',
  title: 'Bình luận',
  ui: ARTICLE_UI,
  outputSchema: { type: 'object', properties: { kind: { type: 'string', enum: ['comments'] } }, required: ['kind'] },
  description: 'Đăng bình luận vào một bài viết bằng tài khoản đang kết nối, hoặc trả lời một bình luận (reply_to = id từ list_comments). Chỉ đăng khi người dùng đã đồng ý nội dung: bình luận hiện công khai và báo cho tác giả.',
  inputSchema: {
    type: 'object',
    properties: {
      article: { type: 'string', description: 'Slug, URL hoặc id của bài.' },
      content: { type: 'string', description: `Nội dung, tối đa ${MAX_COMMENT_LENGTH} ký tự.` },
      reply_to: { type: 'string', description: 'Id bình luận muốn trả lời (bỏ trống để bình luận mới).' },
    },
    required: ['article', 'content'],
    additionalProperties: false,
  },
  async run(args) {
    if (!viewer.keyCanWrite) throw new ToolInputError('Khóa kết nối này chỉ được đọc. Tạo khóa có quyền ghi để bình luận.');
    const a = await readableArticle(viewer, reqString(args, 'article', 400));
    let content = reqString(args, 'content', MAX_COMMENT_LENGTH + 100);
    const replyTo = optString(args, 'reply_to', 40);

    // As on the site, replies sit one level deep: answering a reply goes under its thread, addressed with @name.
    let parentId: string | undefined;
    if (replyTo) {
      const target = await db.comment.findUnique({ where: { id: replyTo }, select: { articleId: true, parentId: true, author: { select: { name: true } } } });
      if (!target || target.articleId !== a.id) throw new ToolInputError(`Không có bình luận "${replyTo}" trong bài này. Dùng list_comments để lấy id.`);
      parentId = target.parentId ?? replyTo;
      if (target.parentId && target.author.name && !content.startsWith('@')) content = `@${target.author.name} ${content}`;
    }

    const res = await postComment({ id: viewer.id, name: viewer.name }, a.id, content, parentId);
    if (!res.ok) throw new ToolInputError(res.error);
    return commentsResult(viewer, a, replyTo ? 'Đã trả lời bình luận.\n\n' : 'Đã đăng bình luận.\n\n');
  },
});

/* ── Comment management, like /admin/comments: admins see every comment, writers those on their own articles ── */

const STATUS: Record<Exclude<Filter, 'all'>, CommentStatus> = { visible: CommentStatus.VISIBLE, hidden: CommentStatus.HIDDEN, spam: CommentStatus.SPAM };
const scopeOf = (viewer: Viewer): ModerationScope => ({ userId: viewer.id, admin: viewer.role === 'ADMIN' });

async function manageResult(viewer: Viewer, o: { filter: Filter; search: string; sort: 'newest' | 'oldest'; page: number; articleId?: string; group?: boolean }, lead = '') {
  const group = o.group !== false && !o.articleId;
  const admin = viewer.role === 'ADMIN';
  const r = await listManagedComments(scopeOf(viewer), { status: o.filter === 'all' ? undefined : STATUS[o.filter], search: o.search || undefined, sort: o.sort, page: o.page, limit: group ? 20 : 10, articleId: o.articleId, groupByArticle: group });
  const article = o.articleId ? await db.article.findUnique({ where: { id: o.articleId }, select: { id: true, title: true } }) : null;
  const view: CommentAdminView = {
    kind: 'comment-admin', admin, filter: o.filter, search: o.search, sort: o.sort, article, group, perArticle: r.perArticle,
    page: r.page, pages: r.pages, total: r.total, counts: r.counts,
    comments: r.comments.map(c => ({
      id: c.id, content: c.content, images: c.images.map(imageUrl).filter((u): u is string => !!u), status: c.status.toLowerCase() as Filter,
      createdAt: c.createdAt.toISOString(), author: c.author.name ?? 'Ẩn danh', mine: c.author.id === viewer.id,
      article: { id: c.article.id, title: c.article.title, url: articleUrl(c.article.slug), image: imageUrl(c.article.thumbnail) ?? imageUrl(c.article.cover) }, replies: c.replies, likes: c.likes,
    })),
    url: admin ? `${SITE_URL}/admin/comments` : `${SITE_URL}/me`,
  };
  const label = { visible: 'Hiển thị', hidden: 'Đã ẩn', spam: 'Spam' };
  const lines = view.comments.map(c => `- [${c.id}] ${c.author} (${ago(c.createdAt)}, ${c.status === 'all' ? '' : label[c.status]}${c.replies ? `, ${c.replies} trả lời` : ''}) trong "${c.article.title}": ${c.content}`);
  const body = `${lead}# Quản lý bình luận${article ? `: ${article.title}` : admin ? '' : ' (bài của bạn)'}\n` +
    `Tất cả ${r.counts.all} · Hiển thị ${r.counts.visible} · Đã ẩn ${r.counts.hidden} · Spam ${r.counts.spam}. Trang ${r.page}/${r.pages}.\n\n` +
    (lines.join('\n') || 'Không có bình luận nào khớp.') + '\n\nTrả lời bằng post_comment (reply_to = id); ẩn, hiện, đánh dấu spam hoặc xoá bằng moderate_comment.';
  return { ...text(body), structuredContent: view };
}

export const manageCommentsTool = (viewer: Viewer): Tool => ({
  name: 'manage_comments',
  title: 'Quản lý bình luận',
  ui: ARTICLE_UI,
  outputSchema: { type: 'object', properties: { kind: { type: 'string', enum: ['comment-admin'] } }, required: ['kind'] },
  annotations: { readOnlyHint: true },
  description: viewer.role === 'ADMIN'
    ? 'Quản lý mọi bình luận trên Lenote (như trang Quản lý bình luận): lọc theo trạng thái, tìm, sắp xếp, phân trang; kèm số đếm từng trạng thái. Để trả lời giúp, soạn rồi gọi propose_comment_replies cho người dùng duyệt.'
    : 'Quản lý bình luận trên các bài viết của bạn: lọc theo trạng thái, tìm, sắp xếp, phân trang; kèm số đếm từng trạng thái. Để trả lời giúp, soạn rồi gọi propose_comment_replies cho người dùng duyệt.',
  inputSchema: {
    type: 'object',
    properties: {
      status: { type: 'string', enum: ['all', 'visible', 'hidden', 'spam'], default: 'all' },
      search: { type: 'string', description: 'Tìm trong nội dung hoặc tên người bình luận.' },
      sort: { type: 'string', enum: ['newest', 'oldest'], default: 'newest' },
      page: { type: 'integer', minimum: 1, default: 1 },
      article: { type: 'string', description: 'Chỉ bình luận của một bài (id hoặc slug).' },
      group: { type: 'boolean', default: true, description: 'Nhóm bình luận theo bài viết.' },
    },
    additionalProperties: false,
  },
  async run(args) {
    const f = optString(args, 'status', 10) ?? 'all';
    const filter = (['all', 'visible', 'hidden', 'spam'].includes(f) ? f : 'all') as Filter;
    const ref = optString(args, 'article', 400);
    let articleId: string | undefined;
    if (ref) {
      const slug = slugFrom(ref, 'article');
      const a = await db.article.findFirst({ where: { OR: [{ id: ref }, { slug }] }, select: { id: true, authorId: true } });
      if (!a || (viewer.role !== 'ADMIN' && a.authorId !== viewer.id)) throw new ToolInputError(`Không tìm thấy bài "${ref}" trong các bài bạn quản lý.`);
      articleId = a.id;
    }
    return manageResult(viewer, { filter, search: optString(args, 'search', 100) ?? '', sort: optString(args, 'sort', 10) === 'oldest' ? 'oldest' : 'newest', page: optInt(args, 'page', 1, 1000, 1), articleId, group: args.group !== false });
  },
});

export const moderateCommentTool = (viewer: Viewer): Tool => ({
  name: 'moderate_comment',
  title: 'Ẩn, hiện hoặc xoá bình luận',
  ui: ARTICLE_UI,
  outputSchema: { type: 'object', properties: { kind: { type: 'string', enum: ['comment-admin'] } }, required: ['kind'] },
  annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true },
  description: 'Ẩn (hide), hiện lại (show), đánh dấu spam (spam) hoặc xoá hẳn (delete, kèm các trả lời) một bình luận bạn quản lý được. Xoá không hoàn tác được: chỉ làm khi người dùng đồng ý.',
  inputSchema: {
    type: 'object',
    properties: {
      comment: { type: 'string', description: 'Id bình luận (từ manage_comments hoặc list_comments).' },
      action: { type: 'string', enum: ['hide', 'show', 'spam', 'delete'] },
      status: { type: 'string', enum: ['all', 'visible', 'hidden', 'spam'], description: 'Bộ lọc của danh sách trả về sau đó.' },
      page: { type: 'integer', minimum: 1 },
    },
    required: ['comment', 'action'],
    additionalProperties: false,
  },
  async run(args) {
    if (!viewer.keyCanWrite) throw new ToolInputError('Khóa kết nối này chỉ được đọc.');
    const id = reqString(args, 'comment', 40);
    const action = reqString(args, 'action', 10);
    const scope = scopeOf(viewer);
    const res = action === 'delete' ? await deleteManagedComment(scope, id)
      : action === 'hide' ? await setCommentStatus(scope, id, CommentStatus.HIDDEN)
      : action === 'show' ? await setCommentStatus(scope, id, CommentStatus.VISIBLE)
      : action === 'spam' ? await setCommentStatus(scope, id, CommentStatus.SPAM)
      : { ok: false as const, error: 'Thao tác không hợp lệ.' };
    if (!res.ok) throw new ToolInputError(res.error);
    const f = optString(args, 'status', 10) ?? 'all';
    const done = { delete: 'Đã xoá bình luận.', hide: 'Đã ẩn bình luận.', show: 'Đã hiện lại bình luận.', spam: 'Đã đánh dấu spam.' }[action as 'delete'];
    return manageResult(viewer, { filter: (['all', 'visible', 'hidden', 'spam'].includes(f) ? f : 'all') as Filter, search: '', sort: 'newest', page: optInt(args, 'page', 1, 1000, 1) }, done + '\n\n');
  },
});

/* ── Comments and replies Claude drafts, the user only confirms: the view shows them, the user posts (post_comment) ── */

type DraftArticle = { id: string; title: string; url: string; image: string | null };
export type ReplyDraftsView = {
  kind: 'reply-drafts';
  items: {
    article: DraftArticle;
    /** The comment answered; null for a new comment on the article itself. */
    comment: { id: string; author: string; content: string; createdAt: string } | null;
    reply: string;
  }[];
  canPost: boolean;
};

const ARTICLE_CARD = { id: true, title: true, slug: true, thumbnail: true, cover: true } as const;
const card = (a: { id: string; title: string; slug: string; thumbnail: string | null; cover: string | null }): DraftArticle =>
  ({ id: a.id, title: a.title, url: articleUrl(a.slug), image: imageUrl(a.thumbnail) ?? imageUrl(a.cover) });

export const proposeRepliesTool = (viewer: Viewer): Tool => ({
  name: 'propose_comment_replies',
  title: 'Đề xuất bình luận và câu trả lời',
  ui: ARTICLE_UI,
  outputSchema: { type: 'object', properties: { kind: { type: 'string', enum: ['reply-drafts'] } }, required: ['kind'] },
  annotations: { readOnlyHint: true },
  description: 'Đưa bình luận hoặc câu trả lời bạn soạn vào khung duyệt: người dùng xem, sửa nếu muốn và tự bấm Đăng. Không đăng gì cả. Mỗi mục: comment (id bình luận) để trả lời bình luận đó, hoặc article (slug/URL/id) để viết bình luận mới cho bài. Dùng khi người dùng nhờ trả lời bình luận hay nhờ viết bình luận cho một bài; sau đó đừng gọi post_comment cho các mục này. Viết ngắn gọn, thân thiện, đúng giọng người dùng, cùng ngôn ngữ với bài/bình luận.',
  inputSchema: {
    type: 'object',
    properties: {
      replies: {
        type: 'array', minItems: 1, maxItems: 20,
        items: {
          type: 'object',
          properties: {
            comment: { type: 'string', description: 'Id bình luận cần trả lời (từ manage_comments hoặc list_comments).' },
            article: { type: 'string', description: 'Slug, URL hoặc id bài, khi viết bình luận mới cho bài (không có comment).' },
            reply: { type: 'string', description: `Nội dung, tối đa ${MAX_COMMENT_LENGTH} ký tự.` },
          },
          required: ['reply'], additionalProperties: false,
        },
      },
    },
    required: ['replies'],
    additionalProperties: false,
  },
  async run(args) {
    const list = Array.isArray(args.replies) ? args.replies.slice(0, 20) as { comment?: unknown; article?: unknown; reply?: unknown }[] : [];
    const str = (x: unknown) => (typeof x === 'string' && x.trim() ? x.trim() : null);
    const wanted = list.filter(r => str(r.reply) && (str(r.comment) || str(r.article)))
      .map(r => ({ comment: str(r.comment), article: str(r.article), reply: str(r.reply)!.slice(0, MAX_COMMENT_LENGTH) }));
    if (!wanted.length) throw new ToolInputError('Cần ít nhất một mục có reply và comment (id bình luận) hoặc article (bài).');
    const audiences = readableAudiences(viewer.role) as ArticleAudience[];
    const readable = { status: 'PUBLISHED' as const, publishedAt: { lte: new Date() }, audience: { in: audiences } };

    const commentIds = wanted.flatMap(w => (w.comment ? [w.comment] : []));
    const rows = commentIds.length ? await db.comment.findMany({
      where: { id: { in: commentIds }, status: CommentStatus.VISIBLE, article: readable },
      select: { id: true, content: true, createdAt: true, author: { select: { name: true } }, article: { select: ARTICLE_CARD } },
    }) : [];
    const byId = new Map(rows.map(r => [r.id, r]));
    const refs = [...new Set(wanted.flatMap(w => (!w.comment && w.article ? [w.article] : [])))];
    const arts = refs.length ? await db.article.findMany({
      where: { ...readable, OR: refs.flatMap(r => [{ slug: slugFrom(r, 'article') }, { id: r }]) },
      select: ARTICLE_CARD,
    }) : [];
    const findArt = (r: string) => arts.find(a => a.id === r || a.slug === slugFrom(r, 'article'));

    const items = wanted.flatMap<ReplyDraftsView['items'][number]>(w => {
      if (w.comment) {
        const c = byId.get(w.comment);
        return c ? [{ article: card(c.article), comment: { id: c.id, author: c.author.name ?? 'Ẩn danh', content: c.content, createdAt: c.createdAt.toISOString() }, reply: w.reply }] : [];
      }
      const a = findArt(w.article!);
      return a ? [{ article: card(a), comment: null, reply: w.reply }] : [];
    });
    if (!items.length) throw new ToolInputError('Không tìm thấy bình luận hay bài nào trong số đó (có thể đã bị ẩn, xoá hoặc bạn không đọc được bài). Dùng manage_comments, list_comments hoặc search_articles để lấy id/slug.');
    const missing = wanted.length - items.length;
    const view: ReplyDraftsView = { kind: 'reply-drafts', items, canPost: viewer.keyCanWrite };
    return {
      ...text(`Đã đưa ${items.length} bản nháp vào khung để người dùng duyệt${missing ? ` (bỏ qua ${missing} mục không tìm thấy)` : ''}. Người dùng sẽ tự bấm Đăng; đừng gọi post_comment cho các mục này.`),
      structuredContent: view,
    };
  },
});
