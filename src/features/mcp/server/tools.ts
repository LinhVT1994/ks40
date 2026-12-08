import 'server-only';

import type { Prisma } from '@prisma/client';
import { db } from '@/lib/db';
import { SITE_URL } from '@/lib/seo';
import { ToolInputError, optInt, optString, reqString, slugFrom, text, type ServerInfo, type Tool } from './protocol';
import type { Viewer } from './auth';
import { accountTools, readMine } from './account-tools';
import { articleUrl, clip, day, glossaryUrl, profileUrl } from './format';
import { renderMarkdown } from './view-markdown';
import { listCommentsTool, manageCommentsTool, moderateCommentTool, postCommentTool, proposeRepliesTool } from './comments-tool';
import { readableAudiences } from './access';
import { shopTools } from './shop-tools';
import { feedTools } from './community-tools';
import { bookTools } from './book-tools';
import { communityEnabled } from '@/features/community/lib/enabled';

export { readableAudiences };
import { ARTICLE_UI, ARTICLE_VIEW_SCHEMA, imageUrl, type ArticleCard, type ArticleView } from './ui';

/*
 * Lenote's MCP tools. Anonymous callers read what a visitor sees on the site: published
 * articles (full text for public ones, summary only for members/premium), the glossary,
 * topics and the shop's public pages. Signed-in callers (API key or OAuth) read articles
 * as their account would and get the account tools in account-tools.ts.
 */

export const SERVER_INFO: ServerInfo = {
  name: 'lenote',
  title: 'Lenote',
  version: '1.0.0',
  websiteUrl: SITE_URL,
  // The logo clients show next to the connector; the same files as the site's icons.
  icons: [
    { src: `${SITE_URL}/icon.svg`, mimeType: 'image/svg+xml', sizes: ['any'] },
    { src: `${SITE_URL}/icon-192.png`, mimeType: 'image/png', sizes: ['192x192'] },
    { src: `${SITE_URL}/icon-512.png`, mimeType: 'image/png', sizes: ['512x512'] },
  ],
  instructions: [
    'Lenote (lenote.dev) là nền tảng bài viết, thuật ngữ và cửa hàng sản phẩm của các tác giả, bằng tiếng Việt cho người làm nghề: CNTT, xây dựng & BIM, tài chính, y tế...',
    'Dùng search_articles / get_article để tìm và đọc bài, search_glossary / get_glossary_term để tra thuật ngữ, list_topics để xem chủ đề, search_products / get_product cho cửa hàng.',
    'Bài dành cho hội viên chỉ trả về tóm tắt; khi đó hãy đưa link để người dùng đọc trên web. Luôn dẫn link gốc khi trích nội dung.',
    'Tác giả sách (và quản trị viên) có thể thiết kế chương sách theo trang, nhiều màu, nhiều ảnh, có sơ đồ: list_my_books, get_book_chapter để đọc chương, get_book_design_guide cho định dạng, rồi design_chapter (cả chương) hoặc edit_chapter_page (một trang); create_book_chapter để thêm chương. Mỗi cuốn sách có một kiểu viết cho mọi chương (list_my_books cho biết): thiết kế theo trang (design_chapter / edit_chapter_page; công thức và hình TikZ là phần tử "math"), LaTeX (write_chapter_latex; get_book_design_guide với format "latex") hoặc Markdown (write_chapter_markdown). Cho người dùng xem bố cục dự kiến trước khi thay một chương đã có nội dung, và đưa link xem thử sau khi lưu.',
    ...(communityEnabled() ? ['Khi đã đăng nhập: list_feed_spaces / read_feed để xem Cộng đồng, get_feed_events để xem việc mới đang chờ người dùng (người mới vào nhóm, câu hỏi chưa có lời giải, bình luận, nhắc tên, việc được giao), search_feed_answers để tìm lời giải cũ và Ghi chú của nhóm trước khi trả lời một câu hỏi, list_faq_candidates để gom câu đã giải vào Ghi chú FAQ của nhóm, post_to_feed để đăng bài vào kênh hoặc nhóm (kể cả bình chọn, với poll_options), comment_on_feed_post để bình luận, like_feed_post để thả tim, vote_feed_poll để bình chọn thay người dùng khi bình chọn cho phép AI (hỏi họ chọn gì trước), choose_feed_answer để chọn lời giải cho câu hỏi của người dùng, follow_feed_channel để theo dõi kênh, create_feed_channel để tạo kênh công khai. Mỗi nhóm (không phải kênh công khai) có không gian làm việc: read_space_workspace (đọc ghi chú, kế hoạch, việc, danh sách tệp), create_feed_plan, update_feed_task, write_space_note. Luôn cho người dùng xem nội dung và nơi đăng trước khi đăng.'] : []),
  ].join('\n'),
};

const CONTENT_MAX = 60_000;
const READABLE = ['PUBLIC', 'MEMBERS', 'PREMIUM'] as const;

const AUDIENCE_NOTE: Record<string, string> = {
  PUBLIC: 'Công khai',
  MEMBERS: 'Dành cho hội viên',
  PREMIUM: 'Dành cho hội viên Premium',
  PRIVATE: 'Riêng tư',
};


const visibleArticle = (): Prisma.ArticleWhereInput => ({
  status: 'PUBLISHED',
  audience: { in: [...READABLE] },
  publishedAt: { lte: new Date() },
});

/** An article as the MCP Apps view shows it. `readable`: the caller gets the full text. */
export function card(a: {
  slug: string; title: string; summary: string | null; audience: string; publishedAt: Date | null; readTime: number;
  thumbnail?: string | null; cover?: string | null; topic: { label: string }; author: { name: string | null };
}, readable: boolean): ArticleCard {
  return {
    slug: a.slug, title: a.title, summary: a.summary ? clip(a.summary.replace(/\s+/g, ' '), 320) : null,
    url: articleUrl(a.slug), topic: a.topic.label, author: a.author.name ?? 'Ẩn danh',
    publishedAt: a.publishedAt?.toISOString() ?? null, readTime: a.readTime,
    audience: AUDIENCE_NOTE[a.audience] ?? a.audience, locked: !readable,
    image: imageUrl(a.thumbnail) ?? imageUrl(a.cover),
  };
}


/* ── Articles ─────────────────────────────────────────────────── */

const searchArticles: Tool = {
  name: 'search_articles',
  title: 'Tìm bài viết',
  ui: ARTICLE_UI,
  outputSchema: ARTICLE_VIEW_SCHEMA,
  description: 'Tìm bài viết đã đăng trên Lenote theo từ khóa (tiêu đề, tóm tắt, nội dung) và/hoặc chủ đề. Không có từ khóa thì trả về bài mới nhất. Kết quả gồm slug để đọc bằng get_article.',
  inputSchema: {
    type: 'object',
    properties: {
      query: { type: 'string', description: 'Từ khóa, ví dụ "TypeScript generics" hoặc "Revit API".' },
      topic: { type: 'string', description: 'Slug chủ đề (xem list_topics), gồm cả chủ đề con.' },
      limit: { type: 'integer', minimum: 1, maximum: 20, default: 10 },
      page: { type: 'integer', minimum: 1, default: 1, description: 'Trang kết quả (mỗi trang `limit` bài).' },
    },
    additionalProperties: false,
  },
  async run(args) {
    const query = optString(args, 'query', 100);
    const topicSlug = optString(args, 'topic', 100);
    const limit = optInt(args, 'limit', 1, 20, 10);
    const page = optInt(args, 'page', 1, 1000, 1);

    let topicIds: string[] | undefined;
    if (topicSlug) {
      const topic = await db.topic.findFirst({ where: { slug: topicSlug, enabled: true }, select: { id: true, children: { select: { id: true } } } });
      if (!topic) throw new ToolInputError(`Không có chủ đề "${topicSlug}". Dùng list_topics để xem danh sách.`);
      topicIds = [topic.id, ...topic.children.map(c => c.id)];
    }

    const where: Prisma.ArticleWhereInput = {
      ...visibleArticle(),
      ...(topicIds && { topicId: { in: topicIds } }),
      ...(query && {
        OR: [
          { title: { contains: query, mode: 'insensitive' } },
          { summary: { contains: query, mode: 'insensitive' } },
          { content: { contains: query, mode: 'insensitive' } },
          { tags: { some: { tag: { name: { contains: query, mode: 'insensitive' } } } } },
        ],
      }),
    };
    // A search ranks up to SEARCH_MAX matches (title hits before body-only hits) and pages through them;
    // the plain newest list pages in the database.
    const SEARCH_MAX = 100;
    const total = query ? Math.min(await db.article.count({ where }), SEARCH_MAX) : await db.article.count({ where });
    const pages = Math.max(1, Math.ceil(total / limit));
    const rows = await db.article.findMany({
      where,
      orderBy: { publishedAt: 'desc' },
      skip: query ? 0 : (page - 1) * limit,
      take: query ? SEARCH_MAX : limit,
      select: {
        slug: true, title: true, summary: true, audience: true, publishedAt: true, readTime: true, thumbnail: true, cover: true,
        topic: { select: { label: true, slug: true } }, author: { select: { name: true } },
      },
    });

    if (rows.length === 0) {
      const empty: ArticleView = { kind: 'articles', query: query || null, articles: [] };
      return { ...text(page > 1 && total ? `Trang ${page} không có bài nào (có ${pages} trang).` : query ? `Không tìm thấy bài viết nào cho "${query}".` : 'Chưa có bài viết nào.'), structuredContent: empty };
    }
    const q = query?.toLowerCase();
    const score = (a: (typeof rows)[number]) => (!q ? 0 : a.title.toLowerCase().includes(q) ? 2 : a.summary?.toLowerCase().includes(q) ? 1 : 0);
    const ranked = rows.map((a, i) => ({ a, i })).sort((x, y) => score(y.a) - score(x.a) || x.i - y.i).map(x => x.a)
      .slice(query ? (page - 1) * limit : 0, query ? page * limit : limit);
    const lines = ranked.map((a, i) => [
      `${(page - 1) * limit + i + 1}. ${a.title}`,
      `   slug: ${a.slug} · ${a.topic.label} · ${a.author.name ?? 'Ẩn danh'} · ${day(a.publishedAt)} · ${a.readTime} phút đọc${a.audience === 'PUBLIC' ? '' : ` · ${AUDIENCE_NOTE[a.audience]}`}`,
      a.summary ? `   ${clip(a.summary.replace(/\s+/g, ' '), 240)}` : '',
      `   ${articleUrl(a.slug)}`,
    ].filter(Boolean).join('\n'));
    const view: ArticleView = {
      kind: 'articles', query: query ?? null,
      articles: ranked.map(a => card(a, a.audience === 'PUBLIC')),
      paging: { tool: 'search_articles', args: { ...(query && { query }), ...(topicSlug && { topic: topicSlug }), limit }, page, pages, total },
    };
    const more = page < pages ? `\n\nTrang ${page}/${pages} (${total} bài). Xem tiếp: page=${page + 1}.` : pages > 1 ? `\n\nTrang ${page}/${pages} (${total} bài).` : '';
    return { ...text(`${ranked.length} bài viết${query ? ` cho "${query}"` : ' mới nhất'}:\n\n${lines.join('\n\n')}${more}`), structuredContent: view };
  },
};

const getArticle = (viewer: Viewer | null): Tool => ({
  name: 'get_article',
  title: 'Đọc bài viết',
  ui: ARTICLE_UI,
  outputSchema: ARTICLE_VIEW_SCHEMA,
  description: viewer
    ? 'Đọc một bài viết theo slug hoặc URL, với quyền của tài khoản đang đăng nhập: bài nào tài khoản đọc được trên web thì có toàn văn (Markdown), còn lại chỉ có tóm tắt và link.'
    : 'Đọc một bài viết theo slug hoặc URL. Bài công khai trả về toàn văn (Markdown); bài dành cho hội viên chỉ có tóm tắt và link (kết nối bằng tài khoản Lenote để đọc toàn văn).',
  inputSchema: {
    type: 'object',
    properties: { slug: { type: 'string', description: 'Slug của bài (từ search_articles) hoặc URL https://lenote.dev/article/…' } },
    required: ['slug'],
    additionalProperties: false,
  },
  async run(args) {
    const slug = slugFrom(reqString(args, 'slug', 400), 'article');
    const readable = readableAudiences(viewer?.role);
    const a = await db.article.findFirst({
      where: { slug, ...visibleArticle(), ...(readable.includes('PRIVATE') && { audience: undefined }) },
      select: {
        slug: true, title: true, summary: true, content: true, audience: true, publishedAt: true, updatedAt: true, readTime: true,
        objectives: true, cover: true, thumbnail: true,
        topic: { select: { label: true } },
        author: { select: { id: true, name: true, username: true } },
        series: { select: { title: true } },
        tags: { select: { tag: { select: { name: true } } } },
      },
    });
    if (!a) throw new ToolInputError(`Không tìm thấy bài viết "${slug}". Dùng search_articles để tìm slug đúng.`);

    const head = [
      `# ${a.title}`,
      '',
      `- URL: ${articleUrl(a.slug)}`,
      `- Tác giả: ${a.author.name ?? 'Ẩn danh'} (${profileUrl(a.author)})`,
      `- Chủ đề: ${a.topic.label}${a.series ? ` · Series: ${a.series.title}` : ''}`,
      `- Đăng: ${day(a.publishedAt)} · Cập nhật: ${day(a.updatedAt)} · ${a.readTime} phút đọc`,
      a.tags.length ? `- Thẻ: ${a.tags.map(t => t.tag.name).join(', ')}` : null,
      `- Quyền đọc: ${AUDIENCE_NOTE[a.audience]}`,
    ].filter(l => l !== null).join('\n');

    const summary = a.summary ? `\n\n## Tóm tắt\n\n${a.summary}` : '';
    const objectives = a.objectives ? `\n\n## Mục tiêu\n\n${a.objectives}` : '';
    const view = (locked: boolean): ArticleView => ({
      kind: 'article',
      article: { ...card(a, !locked), image: imageUrl(a.cover) ?? imageUrl(a.thumbnail), tags: a.tags.map(t => t.tag.name), series: a.series?.title ?? null },
    });
    if (!readable.includes(a.audience)) {
      const why = viewer ? 'Tài khoản của bạn chưa đủ quyền đọc toàn văn bài này' : 'Toàn văn bài này chỉ dành cho hội viên';
      return { ...text(`${head}${summary}${objectives}\n\n---\n${why}. Đọc tại ${articleUrl(a.slug)}`), structuredContent: view(true) };
    }
    const body = a.content.length > CONTENT_MAX ? `${a.content.slice(0, CONTENT_MAX)}\n\n…(đã cắt bớt, đọc tiếp tại ${articleUrl(a.slug)})` : a.content;
    return { ...text(`${head}${summary}\n\n## Nội dung\n\n${body}`), structuredContent: view(false) };
  },
});

/** Longest text the view renders; longer articles end with a link to read on. */
const VIEW_CONTENT_MAX = 150_000;

/**
 * The view's "Đọc bài" button: the article's full text as HTML, for the view alone (hidden from the
 * model where the host supports it). Same access rules as get_article; `id` reads one of your own drafts.
 */
const readArticle = (viewer: Viewer | null): Tool => ({
  name: 'read_article',
  title: 'Hiện toàn văn trong khung xem trước',
  ui: ARTICLE_UI,
  appOnly: true,
  outputSchema: ARTICLE_VIEW_SCHEMA,
  description: 'Chỉ dành cho khung xem trước của Lenote: tải toàn văn bài để hiển thị. Không dùng để trả lời người dùng; khi cần nội dung bài, gọi get_article.',
  inputSchema: {
    type: 'object',
    properties: { slug: { type: 'string' }, id: { type: 'string', description: 'id bài của chính bạn (bản nháp, chờ duyệt…).' } },
    additionalProperties: false,
  },
  async run(args) {
    const html = (md: string, url: string) => renderMarkdown(md.length > VIEW_CONTENT_MAX ? `${md.slice(0, VIEW_CONTENT_MAX)}\n\n…(đã cắt bớt, đọc tiếp tại ${url})` : md);
    if (args.id !== undefined) {
      if (!viewer) throw new ToolInputError('Cần đăng nhập để xem bài của bạn.');
      const { card: c, content } = await readMine(viewer, reqString(args, 'id', 50));
      return { ...text(`Đã hiện "${c.title}" trong khung xem trước.`), structuredContent: { kind: 'article', article: { ...c, contentHtml: html(content, c.url), ...(c.editable && { markdown: content }) } } };
    }
    const r = await getArticle(viewer).run({ slug: reqString(args, 'slug', 400) });
    const v = r.structuredContent as ArticleView | undefined;
    if (!v || v.kind !== 'article' || v.article.locked) return { ...text('Bài này không đọc toàn văn được với tài khoản hiện tại.'), structuredContent: v };
    const row = await db.article.findFirst({ where: { slug: v.article.slug }, select: { content: true } });
    return { ...text(`Đã hiện "${v.article.title}" trong khung xem trước.`), structuredContent: { kind: 'article', article: { ...v.article, contentHtml: html(row?.content ?? '', v.article.url) } } };
  },
});

/** The editor's "Xem trước" tab: Markdown as the view shows it. For the view alone. */
const previewMarkdown: Tool = {
  name: 'preview_markdown',
  title: 'Xem trước Markdown trong khung soạn thảo',
  ui: ARTICLE_UI,
  appOnly: true,
  outputSchema: { type: 'object', properties: { html: { type: 'string' } }, required: ['html'] },
  description: 'Chỉ dành cho khung soạn thảo của Lenote: chuyển Markdown thành HTML để xem trước. Không dùng để trả lời người dùng.',
  inputSchema: { type: 'object', properties: { markdown: { type: 'string' } }, required: ['markdown'], additionalProperties: false },
  async run(args) {
    const md = typeof args.markdown === 'string' ? args.markdown.slice(0, VIEW_CONTENT_MAX) : '';
    return { ...text('Đã dựng bản xem trước.'), structuredContent: { html: renderMarkdown(md) } };
  },
};

const listTopics: Tool = {
  name: 'list_topics',
  title: 'Danh sách chủ đề',
  description: 'Các chủ đề (ngành) trên Lenote kèm chủ đề con và số bài đã đăng. Dùng slug để lọc trong search_articles.',
  inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  async run() {
    const topics = await db.topic.findMany({
      where: { enabled: true },
      orderBy: [{ order: 'asc' }, { label: 'asc' }],
      select: { id: true, slug: true, label: true, parentId: true, _count: { select: { articles: { where: visibleArticle() } } } },
    });
    const roots = topics.filter(t => !t.parentId);
    const lines = roots.flatMap(r => {
      const children = topics.filter(c => c.parentId === r.id);
      const total = r._count.articles + children.reduce((n, c) => n + c._count.articles, 0);
      return [
        `- ${r.label} (slug: ${r.slug}, ${total} bài)`,
        ...children.map(c => `  - ${c.label} (slug: ${c.slug}, ${c._count.articles} bài)`),
      ];
    });
    return text(lines.length ? `Chủ đề trên Lenote:\n\n${lines.join('\n')}` : 'Chưa có chủ đề nào.');
  },
};

/* ── Glossary ─────────────────────────────────────────────────── */

const searchGlossary: Tool = {
  name: 'search_glossary',
  title: 'Tra thuật ngữ',
  description: 'Tra thuật ngữ chuyên ngành trong từ điển Lenote theo từ khóa. Trả về định nghĩa ngắn và slug để xem đầy đủ bằng get_glossary_term.',
  inputSchema: {
    type: 'object',
    properties: {
      query: { type: 'string', description: 'Thuật ngữ hoặc từ khóa, ví dụ "BIM", "LOD", "API".' },
      limit: { type: 'integer', minimum: 1, maximum: 30, default: 10 },
    },
    additionalProperties: false,
  },
  async run(args) {
    const query = optString(args, 'query', 100);
    const limit = optInt(args, 'limit', 1, 30, 10);
    const rows = await db.glossaryTerm.findMany({
      where: {
        status: 'PUBLISHED',
        ...(query && { OR: [{ term: { contains: query, mode: 'insensitive' } }, { shortDef: { contains: query, mode: 'insensitive' } }] }),
      },
      orderBy: query ? { term: 'asc' } : { updatedAt: 'desc' },
      take: limit,
      select: { slug: true, term: true, shortDef: true, topic: { select: { label: true } } },
    });
    if (rows.length === 0) return text(query ? `Không có thuật ngữ nào khớp "${query}".` : 'Từ điển chưa có thuật ngữ nào.');
    return text(rows.map(t => `- **${t.term}**${t.topic ? ` (${t.topic.label})` : ''}: ${t.shortDef}\n  slug: ${t.slug} · ${glossaryUrl(t.slug)}`).join('\n'));
  },
};

const getGlossaryTerm: Tool = {
  name: 'get_glossary_term',
  title: 'Xem thuật ngữ',
  description: 'Định nghĩa đầy đủ của một thuật ngữ theo slug hoặc URL.',
  inputSchema: {
    type: 'object',
    properties: { slug: { type: 'string', description: 'Slug (từ search_glossary) hoặc URL https://lenote.dev/glossary/…' } },
    required: ['slug'],
    additionalProperties: false,
  },
  async run(args) {
    const slug = slugFrom(reqString(args, 'slug', 400), 'glossary');
    const t = await db.glossaryTerm.findFirst({
      where: { slug, status: 'PUBLISHED' },
      select: { slug: true, term: true, shortDef: true, definition: true, updatedAt: true, topic: { select: { label: true } } },
    });
    if (!t) throw new ToolInputError(`Không tìm thấy thuật ngữ "${slug}". Dùng search_glossary để tìm.`);
    return text([
      `# ${t.term}`, '',
      `- URL: ${glossaryUrl(t.slug)}`,
      t.topic ? `- Chủ đề: ${t.topic.label}` : null,
      `- Cập nhật: ${day(t.updatedAt)}`, '',
      `**Tóm tắt:** ${t.shortDef}`, '',
      clip(t.definition, CONTENT_MAX),
    ].filter(l => l !== null).join('\n'));
  },
};

/** The tools this caller gets: the public set, plus account tools when signed in. */
export const toolsFor = (viewer: Viewer | null): Tool[] => [
  searchArticles, getArticle(viewer), readArticle(viewer), listCommentsTool(viewer), previewMarkdown, listTopics, searchGlossary, getGlossaryTerm, ...shopTools(viewer),
  ...(viewer ? [postCommentTool(viewer), proposeRepliesTool(viewer), ...accountTools(viewer), ...(communityEnabled() ? feedTools(viewer) : [])] : []),
  ...(viewer && (viewer.isWriter || viewer.role === 'ADMIN') ? [manageCommentsTool(viewer), moderateCommentTool(viewer)] : []),
  // Designing books: admins, and writers who author a book, with a key allowed to write.
  ...(viewer?.designsBooks && viewer.isWriter && viewer.keyCanWrite ? bookTools(viewer) : []),
];

/** The public tool set, for docs. */
export const PUBLIC_TOOLS = toolsFor(null);
