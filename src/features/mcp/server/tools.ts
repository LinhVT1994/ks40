import 'server-only';

import type { Prisma } from '@prisma/client';
import { db } from '@/lib/db';
import { formatVnd } from '@/features/consultations/lib/payment';
import { getCategoryLookup, getVisibleCategories } from '@/features/shop/server/categories';
import { ToolInputError, optInt, optString, reqString, slugFrom, text, type ServerInfo, type Tool } from './protocol';
import type { Viewer } from './auth';
import { accountTools } from './account-tools';
import { articleUrl, clip, day, glossaryUrl, productUrl, profileUrl } from './format';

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
  instructions: [
    'Lenote (lenote.dev) là nền tảng bài viết, thuật ngữ và cửa hàng sản phẩm của các tác giả, bằng tiếng Việt cho người làm nghề: CNTT, xây dựng & BIM, tài chính, y tế...',
    'Dùng search_articles / get_article để tìm và đọc bài, search_glossary / get_glossary_term để tra thuật ngữ, list_topics để xem chủ đề, search_products / get_product cho cửa hàng.',
    'Bài dành cho hội viên chỉ trả về tóm tắt; khi đó hãy đưa link để người dùng đọc trên web. Luôn dẫn link gốc khi trích nội dung.',
  ].join('\n'),
};

const CONTENT_MAX = 60_000;
const READABLE = ['PUBLIC', 'MEMBERS', 'PREMIUM'] as const;
/** Which audiences a role may read in full; mirrors the article page. */
export function readableAudiences(role: string | undefined): string[] {
  if (role === 'ADMIN') return ['PUBLIC', 'MEMBERS', 'PREMIUM', 'PRIVATE'];
  if (role === 'PREMIUM') return ['PUBLIC', 'MEMBERS', 'PREMIUM'];
  if (role === 'MEMBER') return ['PUBLIC', 'MEMBERS'];
  return ['PUBLIC'];
}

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

const visibleProduct: Prisma.ProductWhereInput = { status: 'PUBLISHED', seller: { status: 'ACTIVE', canSell: true } };

/* ── Articles ─────────────────────────────────────────────────── */

const searchArticles: Tool = {
  name: 'search_articles',
  title: 'Tìm bài viết',
  description: 'Tìm bài viết đã đăng trên Lenote theo từ khóa (tiêu đề, tóm tắt, nội dung) và/hoặc chủ đề. Không có từ khóa thì trả về bài mới nhất. Kết quả gồm slug để đọc bằng get_article.',
  inputSchema: {
    type: 'object',
    properties: {
      query: { type: 'string', description: 'Từ khóa, ví dụ "TypeScript generics" hoặc "Revit API".' },
      topic: { type: 'string', description: 'Slug chủ đề (xem list_topics), gồm cả chủ đề con.' },
      limit: { type: 'integer', minimum: 1, maximum: 20, default: 10 },
    },
    additionalProperties: false,
  },
  async run(args) {
    const query = optString(args, 'query', 100);
    const topicSlug = optString(args, 'topic', 100);
    const limit = optInt(args, 'limit', 1, 20, 10);

    let topicIds: string[] | undefined;
    if (topicSlug) {
      const topic = await db.topic.findFirst({ where: { slug: topicSlug, enabled: true }, select: { id: true, children: { select: { id: true } } } });
      if (!topic) throw new ToolInputError(`Không có chủ đề "${topicSlug}". Dùng list_topics để xem danh sách.`);
      topicIds = [topic.id, ...topic.children.map(c => c.id)];
    }

    const rows = await db.article.findMany({
      where: {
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
      },
      orderBy: { publishedAt: 'desc' },
      // Over-fetch when searching, then put title hits before body-only hits.
      take: query ? Math.min(limit * 4, 80) : limit,
      select: {
        slug: true, title: true, summary: true, audience: true, publishedAt: true, readTime: true,
        topic: { select: { label: true, slug: true } }, author: { select: { name: true } },
      },
    });

    if (rows.length === 0) return text(query ? `Không tìm thấy bài viết nào cho "${query}".` : 'Chưa có bài viết nào.');
    const q = query?.toLowerCase();
    const score = (a: (typeof rows)[number]) => (!q ? 0 : a.title.toLowerCase().includes(q) ? 2 : a.summary?.toLowerCase().includes(q) ? 1 : 0);
    const ranked = rows.map((a, i) => ({ a, i })).sort((x, y) => score(y.a) - score(x.a) || x.i - y.i).slice(0, limit).map(x => x.a);
    const lines = ranked.map((a, i) => [
      `${i + 1}. ${a.title}`,
      `   slug: ${a.slug} · ${a.topic.label} · ${a.author.name ?? 'Ẩn danh'} · ${day(a.publishedAt)} · ${a.readTime} phút đọc${a.audience === 'PUBLIC' ? '' : ` · ${AUDIENCE_NOTE[a.audience]}`}`,
      a.summary ? `   ${clip(a.summary.replace(/\s+/g, ' '), 240)}` : '',
      `   ${articleUrl(a.slug)}`,
    ].filter(Boolean).join('\n'));
    return text(`${ranked.length} bài viết${query ? ` cho "${query}"` : ' mới nhất'}:\n\n${lines.join('\n\n')}`);
  },
};

const getArticle = (viewer: Viewer | null): Tool => ({
  name: 'get_article',
  title: 'Đọc bài viết',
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
        objectives: true,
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
    if (!readable.includes(a.audience)) {
      const why = viewer ? 'Tài khoản của bạn chưa đủ quyền đọc toàn văn bài này' : 'Toàn văn bài này chỉ dành cho hội viên';
      return text(`${head}${summary}${objectives}\n\n---\n${why}. Đọc tại ${articleUrl(a.slug)}`);
    }
    const body = a.content.length > CONTENT_MAX ? `${a.content.slice(0, CONTENT_MAX)}\n\n…(đã cắt bớt, đọc tiếp tại ${articleUrl(a.slug)})` : a.content;
    return text(`${head}${summary}\n\n## Nội dung\n\n${body}`);
  },
});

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

/* ── Shop ─────────────────────────────────────────────────────── */

const priceLine = (p: { price: number; fullPrice: number | null }) =>
  p.fullPrice !== null
    ? `Gói Thường ${p.price > 0 ? formatVnd(p.price) : 'miễn phí'} · Gói Full ${formatVnd(p.fullPrice)} (kèm mọi bản cập nhật)`
    : p.price > 0 ? formatVnd(p.price) : 'Miễn phí';

const searchProducts: Tool = {
  name: 'search_products',
  title: 'Tìm sản phẩm',
  description: 'Tìm sản phẩm đang bán trong cửa hàng Lenote. Lọc theo danh mục bằng slug; slug sai sẽ trả về danh sách danh mục hiện có.',
  inputSchema: {
    type: 'object',
    properties: {
      query: { type: 'string', description: 'Từ khóa trong tên hoặc mô tả ngắn.' },
      category: { type: 'string', description: 'Slug danh mục, ví dụ "template". Bỏ trống để tìm mọi danh mục.' },
      limit: { type: 'integer', minimum: 1, maximum: 30, default: 10 },
    },
    additionalProperties: false,
  },
  async run(args) {
    const query = optString(args, 'query', 100);
    const category = optString(args, 'category', 40);
    if (category) {
      const cats = await getVisibleCategories();
      if (!cats.some(c => c.slug === category)) throw new ToolInputError(`Danh mục không hợp lệ: ${category}. Danh mục hiện có: ${cats.map(c => `${c.slug} (${c.label})`).join(', ')}.`);
    }
    const limit = optInt(args, 'limit', 1, 30, 10);
    const rows = await db.product.findMany({
      where: {
        ...visibleProduct,
        ...(category && { category }),
        ...(query && { OR: [{ title: { contains: query, mode: 'insensitive' } }, { summary: { contains: query, mode: 'insensitive' } }] }),
      },
      orderBy: { publishedAt: 'desc' },
      take: limit,
      select: { slug: true, title: true, summary: true, category: true, price: true, fullPrice: true, version: true, seller: { select: { name: true } } },
    });
    if (rows.length === 0) return text(query || category ? 'Không có sản phẩm nào khớp.' : 'Cửa hàng chưa có sản phẩm nào.');
    const categoryOf = await getCategoryLookup();
    return text(rows.map((p, i) => [
      `${i + 1}. ${p.title}${p.version ? ` (v${p.version.replace(/^v/i, '')})` : ''}`,
      `   slug: ${p.slug} · ${categoryOf(p.category).label} · ${p.seller.name ?? ''} · ${priceLine(p)}`,
      `   ${clip(p.summary, 240)}`,
      `   ${productUrl(p.slug)}`,
    ].join('\n')).join('\n\n'));
  },
};

const getProduct: Tool = {
  name: 'get_product',
  title: 'Xem sản phẩm',
  description: 'Thông tin công khai của một sản phẩm: mô tả, giá các gói, phiên bản và lịch sử cập nhật. Không bao gồm file tải về hay hướng dẫn riêng cho người mua.',
  inputSchema: {
    type: 'object',
    properties: { slug: { type: 'string', description: 'Slug (từ search_products) hoặc URL https://lenote.dev/shop/…' } },
    required: ['slug'],
    additionalProperties: false,
  },
  async run(args) {
    const slug = slugFrom(reqString(args, 'slug', 400), 'shop');
    const p = await db.product.findFirst({
      where: { slug, ...visibleProduct },
      select: {
        slug: true, title: true, summary: true, description: true, category: true, price: true, fullPrice: true, version: true, updatedAt: true,
        seller: { select: { id: true, name: true, username: true } },
        releases: { orderBy: { createdAt: 'desc' }, take: 10, select: { version: true, notes: true, createdAt: true } },
        _count: { select: { orderItems: { where: { order: { status: 'PAID' } } } } },
      },
    });
    if (!p) throw new ToolInputError(`Không tìm thấy sản phẩm "${slug}". Dùng search_products để tìm.`);
    const categoryOf = await getCategoryLookup();
    const releases = p.releases.map(r => `### ${r.version} · ${day(r.createdAt)}\n\n${clip(r.notes, 2000)}`).join('\n\n');
    return text([
      `# ${p.title}`, '',
      `- URL (mua tại đây): ${productUrl(p.slug)}`,
      `- Người bán: ${p.seller.name ?? ''} (${profileUrl(p.seller)})`,
      `- Danh mục: ${categoryOf(p.category).label}${p.version ? ` · Phiên bản: ${p.version}` : ''} · ${p._count.orderItems} lượt mua`,
      `- Giá: ${priceLine(p)}`, '',
      p.summary, '',
      '## Mô tả', '',
      clip(p.description, CONTENT_MAX),
      releases ? `\n## Lịch sử phiên bản\n\n${releases}` : '',
    ].join('\n').trimEnd());
  },
};

/** The tools this caller gets: the public set, plus account tools when signed in. */
export const toolsFor = (viewer: Viewer | null): Tool[] => [
  searchArticles, getArticle(viewer), listTopics, searchGlossary, getGlossaryTerm, searchProducts, getProduct,
  ...(viewer ? accountTools(viewer) : []),
];

/** The public tool set, for docs. */
export const PUBLIC_TOOLS = toolsFor(null);
