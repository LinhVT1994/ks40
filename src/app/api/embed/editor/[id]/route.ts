import { db } from '@/lib/db';
import { updateDraft } from '@/features/member/server/articles';
import { readTimeOf } from '@/features/mcp/lib/article-input';
import { parseSeoFields } from '@/features/mcp/lib/seo';
import { bearer, verifyEditorToken } from '@/features/mcp/server/editor-token';

/**
 * The embedded editor's data (/embed/editor/[id], opened from Claude): GET loads the draft, POST
 * saves it. Authorized by the short-lived editor token (Authorization: Bearer), not the login cookie,
 * which a frame on claude.ai doesn't carry.
 */
type Ctx = { params: Promise<{ id: string }> };

const EDITABLE = new Set(['DRAFT', 'PENDING', 'REJECTED']);
const deny = (status: number, error: string) => Response.json({ error }, { status, headers: { 'cache-control': 'no-store' } });

async function writer(req: Request, id: string) {
  const claim = verifyEditorToken(bearer(req), id);
  if (!claim) return null;
  const u = await db.user.findUnique({ where: { id: claim.userId }, select: { id: true, name: true, username: true, image: true, role: true, status: true, canWrite: true } });
  return u && u.status === 'ACTIVE' && (u.role === 'ADMIN' || u.canWrite) ? u : null;
}

/** The series banner the article page would show, with this (unpublished) article in its place. */
async function seriesContext(seriesId: string, a: { id: string; title: string; slug: string; seriesOrder: number | null }) {
  const [series, published] = await Promise.all([
    db.series.findUnique({ where: { id: seriesId }, select: { id: true, title: true, slug: true } }),
    db.article.findMany({ where: { seriesId, status: 'PUBLISHED', id: { not: a.id } }, orderBy: { seriesOrder: 'asc' }, select: { title: true, slug: true, seriesOrder: true } }),
  ]);
  if (!series) return null;
  const self = { title: a.title, slug: a.slug, seriesOrder: a.seriesOrder ?? (published.at(-1)?.seriesOrder ?? 0) + 1 };
  const articles = [...published.map(p => ({ ...p, seriesOrder: p.seriesOrder ?? 0 })), self].sort((x, y) => x.seriesOrder - y.seriesOrder);
  const i = articles.indexOf(self);
  return { series, articles, currentIndex: i, total: articles.length, prev: articles[i - 1] ?? null, next: articles[i + 1] ?? null, currentOrder: self.seriesOrder };
}

export async function GET(req: Request, { params }: Ctx) {
  const { id } = await params;
  const u = await writer(req, id);
  if (!u) return deny(401, 'Link trình soạn đã hết hạn. Bấm "Sửa ngay tại đây" lần nữa để mở lại.');
  const a = await db.article.findUnique({
    where: { id },
    select: {
      id: true, title: true, slug: true, summary: true, overview: true, objectives: true, content: true, status: true, authorId: true,
      audience: true, seriesId: true, seriesOrder: true,
      cover: true, coverPosition: true, thumbnail: true, thumbnailPosition: true,
      seoTitle: true, seoDescription: true, canonicalUrl: true, ogImage: true, focusKeyword: true,
      topic: { select: { id: true, slug: true, label: true, emoji: true, color: true, order: true, enabled: true, parentId: true } },
      tags: { select: { tag: { select: { name: true } } } },
    },
  });
  if (!a || a.authorId !== u.id) return deny(404, 'Không tìm thấy bản nháp của bạn.');
  return Response.json({
    article: { ...a, tags: a.tags.map(t => t.tag.name), editable: EDITABLE.has(a.status) },
    // SEO is set by admins only, as on the web editor.
    canEditSeo: u.role === 'ADMIN',
    series: a.seriesId ? await seriesContext(a.seriesId, a) : null,
    author: { name: u.name ?? u.username ?? 'Tác giả', image: u.image ?? undefined },
  }, { headers: { 'cache-control': 'no-store' } });
}

export async function POST(req: Request, { params }: Ctx) {
  const { id } = await params;
  const u = await writer(req, id);
  if (!u) return deny(401, 'Link trình soạn đã hết hạn. Bấm "Sửa ngay tại đây" lần nữa để mở lại.');
  const body = await req.json().catch(() => null) as Record<string, unknown> | null;
  if (!body) return deny(400, 'Dữ liệu không hợp lệ.');

  const str = (k: string, max: number) => {
    const v = body[k];
    if (v === undefined) return undefined;
    if (typeof v !== 'string' || v.length > max) throw new Error(`${k} không hợp lệ.`);
    return v;
  };
  let edit: { title?: string; slug?: string; summary?: string; overview?: string; objectives?: string; content?: string };
  try {
    edit = { title: str('title', 200)?.trim(), slug: str('slug', 120)?.trim(), summary: str('summary', 1000), overview: str('overview', 5000), objectives: str('objectives', 5000), content: str('content', 500_000) };
  } catch (e) {
    return deny(400, (e as Error).message);
  }
  if (edit.title !== undefined && !edit.title) return deny(400, 'Tiêu đề không được để trống.');
  const seo = parseSeoFields({ seo_title: body.seoTitle, seo_description: body.seoDescription, canonical_url: body.canonicalUrl, og_image: body.ogImage });
  if (!seo.ok) return deny(400, seo.error);
  if (Object.keys(seo.fields).length && u.role !== 'ADMIN') return deny(403, 'Chỉ quản trị viên mới đặt được SEO.');
  // The focus keyword only drives the checks in the SEO tab, so the author sets it too.
  let focusKeyword: string | null | undefined;
  try { focusKeyword = str('focusKeyword', 100)?.replace(/\s+/g, ' ').trim(); } catch (e) { return deny(400, (e as Error).message); }
  if (focusKeyword === '') focusKeyword = null;
  if (edit.slug !== undefined) {
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(edit.slug) || edit.slug.length < 3) return deny(400, 'Slug chỉ gồm chữ thường không dấu, số và dấu gạch ngang (ít nhất 3 ký tự).');
    const taken = await db.article.findFirst({ where: { slug: edit.slug, id: { not: id } }, select: { id: true } });
    if (taken) return deny(409, 'Slug này đã có bài khác dùng.');
  }

  const a = await db.article.findUnique({ where: { id }, select: { status: true, authorId: true } });
  if (!a || a.authorId !== u.id) return deny(404, 'Không tìm thấy bản nháp của bạn.');
  if (!EDITABLE.has(a.status)) return deny(409, 'Bài đã được duyệt, không sửa ở đây được.');

  const data = { ...Object.fromEntries(Object.entries(edit).filter(([, v]) => v !== undefined)), ...seo.fields, ...(focusKeyword !== undefined && { focusKeyword }) };
  const res = await updateDraft(u, id, { ...data, ...(edit.content !== undefined && { readTime: readTimeOf(edit.content) }) } as Parameters<typeof updateDraft>[2]);
  if (!res.success) return deny(400, res.error);
  return Response.json({ ok: true, savedAt: new Date().toISOString(), changed: Object.keys(data) }, { headers: { 'cache-control': 'no-store' } });
}
