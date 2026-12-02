/*
 * A quick SEO check for articles written through MCP, so the assistant can fix issues before
 * publishing. The page uses the title as <title> (with " | Lenote" in social cards) and the
 * summary as the meta description.
 */

export const SEO = {
  title: { min: 30, max: 65 },
  description: { min: 110, max: 160 },
  minWords: 300,
  tags: { min: 3, max: 8 },
  slugMax: 80,
} as const;

export type SeoInput = {
  title: string; slug: string; summary: string | null; content: string; tags: string[];
  seoTitle?: string | null; seoDescription?: string | null; canonicalUrl?: string | null; ogImage?: string | null;
  thumbnail?: string | null; cover?: string | null;
};
export type SeoIssue = { level: 'error' | 'warn'; text: string };

const words = (s: string) => s.replace(/```[\s\S]*?```/g, ' ').split(/\s+/).filter(Boolean).length;

/** Problems worth fixing, most important first. Empty when the article looks good. */
export function seoCheck(a: SeoInput): SeoIssue[] {
  const issues: SeoIssue[] = [];
  // What search engines see: the SEO overrides when set, else the title and summary.
  const titleField = a.seoTitle ? 'seo_title' : 'Tiêu đề';
  const t = (a.seoTitle ?? a.title).trim().length;
  if (t < SEO.title.min) issues.push({ level: 'warn', text: `${titleField} ${t} ký tự, hơi ngắn: nên ${SEO.title.min}–${SEO.title.max} ký tự và chứa từ khóa chính.` });
  if (t > SEO.title.max) issues.push({ level: 'warn', text: `${titleField} ${t} ký tự: Google sẽ cắt bớt, nên ≤ ${SEO.title.max} ký tự (đặt seo_title ngắn hơn nếu muốn giữ tiêu đề bài dài).` });

  const descField = a.seoDescription ? 'seo_description' : 'Summary';
  const d = (a.seoDescription ?? a.summary)?.trim().length ?? 0;
  if (d === 0) issues.push({ level: 'error', text: `Thiếu meta description: đặt "summary" (hoặc "seo_description") ${SEO.description.min}–${SEO.description.max} ký tự, có từ khóa chính.` });
  else if (d < SEO.description.min) issues.push({ level: 'warn', text: `${descField} ${d} ký tự, ngắn: nên ${SEO.description.min}–${SEO.description.max} ký tự.` });
  else if (d > SEO.description.max) issues.push({ level: 'warn', text: `${descField} ${d} ký tự: Google sẽ cắt ở khoảng ${SEO.description.max} ký tự.` });
  if (!a.ogImage && !a.thumbnail && !a.cover) issues.push({ level: 'warn', text: 'Chưa có ảnh chia sẻ: đang dùng ảnh tạo tự động. Đặt "og_image" (1200×630) để bài nổi bật khi chia sẻ.' });

  const body = a.content.replace(/```[\s\S]*?```/g, '');
  if (/^#\s/m.test(body)) issues.push({ level: 'error', text: 'Nội dung có tiêu đề cấp 1 (# ...): trang đã dùng tiêu đề bài làm H1, hãy đổi thành ## hoặc ###.' });
  const h2 = (body.match(/^##\s/gm) ?? []).length;
  if (h2 < 2) issues.push({ level: 'warn', text: 'Nên chia bài thành ít nhất 2 mục bằng "## ", có từ khóa trong tiêu đề mục.' });
  if (/^###\s/m.test(body) && h2 === 0) issues.push({ level: 'warn', text: 'Có "###" nhưng không có "##": giữ thứ tự tiêu đề H2 → H3.' });

  const n = words(a.content);
  if (n < SEO.minWords) issues.push({ level: 'warn', text: `Bài có ${n} từ: bài dưới ${SEO.minWords} từ thường khó lên top, nên viết đầy đủ hơn.` });

  if (a.tags.length < SEO.tags.min) issues.push({ level: 'warn', text: `Có ${a.tags.length} thẻ: nên ${SEO.tags.min}–${SEO.tags.max} thẻ sát nội dung.` });
  if (a.tags.length > SEO.tags.max) issues.push({ level: 'warn', text: `Có ${a.tags.length} thẻ: nhiều quá, giữ ${SEO.tags.max} thẻ sát nội dung nhất.` });

  const noAlt = (a.content.match(/!\[\s*\]\(/g) ?? []).length;
  if (noAlt) issues.push({ level: 'warn', text: `${noAlt} ảnh chưa có mô tả (alt): viết ![mô tả](url).` });
  if (!/\]\((https?:\/\/(www\.)?lenote\.dev)?\/(article|glossary|topic)\//.test(a.content)) {
    issues.push({ level: 'warn', text: 'Chưa có link nội bộ: thêm 1–3 link tới bài hoặc thuật ngữ liên quan trên Lenote (tìm bằng search_articles / search_glossary).' });
  }
  if (a.slug.length > SEO.slugMax || a.slug.split('-').length > 10) issues.push({ level: 'warn', text: `Slug "${a.slug}" dài: nên 3–8 từ chứa từ khóa chính.` });

  return issues.sort((x, y) => (x.level === y.level ? 0 : x.level === 'error' ? -1 : 1));
}

/** The check as text for a tool result. */
export function seoReport(a: SeoInput, url: string): string {
  const issues = seoCheck(a);
  const preview = [
    'Hiển thị trên Google / khi chia sẻ:',
    `- Title: ${a.seoTitle ?? a.title} | Lenote`,
    `- Description: ${a.seoDescription ?? a.summary ?? '(trống)'}`,
    `- Ảnh chia sẻ: ${a.ogImage ?? a.thumbnail ?? a.cover ?? '(ảnh tạo tự động)'}`,
    `- Canonical: ${a.canonicalUrl ?? url}`,
  ].join('\n');
  if (issues.length === 0) return `${preview}\n\nSEO: ổn (tiêu đề, meta description, ảnh chia sẻ, cấu trúc, độ dài, thẻ, link nội bộ).`;
  return `${preview}\n\nSEO: ${issues.length} điểm nên sửa\n${issues.map(i => `- ${i.level === 'error' ? '[Cần sửa]' : '[Nên sửa]'} ${i.text}`).join('\n')}`;
}

export const SEO_LIMITS = { seoTitle: 100, seoDescription: 300, url: 500 } as const;
export type SeoFields = { seoTitle?: string | null; seoDescription?: string | null; canonicalUrl?: string | null; ogImage?: string | null };

/**
 * The SEO overrides present in tool arguments (seo_title, seo_description, canonical_url, og_image).
 * An empty string clears one (back to the default).
 */
export function parseSeoFields(args: Record<string, unknown>): { ok: true; fields: SeoFields } | { ok: false; error: string } {
  const fields: SeoFields = {};
  const map = [['seo_title', 'seoTitle'], ['seo_description', 'seoDescription'], ['canonical_url', 'canonicalUrl'], ['og_image', 'ogImage']] as const;
  for (const [arg, key] of map) {
    const v = args[arg];
    if (v === undefined) continue;
    if (v !== null && typeof v !== 'string') return { ok: false, error: `"${arg}" phải là chuỗi.` };
    const t = (v ?? '').replace(/\s+/g, ' ').trim();
    if (!t) { fields[key] = null; continue; }
    if (key === 'seoTitle' && t.length > SEO_LIMITS.seoTitle) return { ok: false, error: `"seo_title" tối đa ${SEO_LIMITS.seoTitle} ký tự (nên ≤ ${SEO.title.max}).` };
    if (key === 'seoDescription' && t.length > SEO_LIMITS.seoDescription) return { ok: false, error: `"seo_description" tối đa ${SEO_LIMITS.seoDescription} ký tự (nên ${SEO.description.min}–${SEO.description.max}).` };
    if (key === 'canonicalUrl' || key === 'ogImage') {
      if (t.length > SEO_LIMITS.url) return { ok: false, error: `"${arg}" quá dài.` };
      const local = key === 'ogImage' && /^\/uploads\/[\w./-]+$/.test(t) && !t.includes('..');
      let https = false;
      try { const u = new URL(t); https = u.protocol === 'https:' && !!u.hostname && !u.username && !u.password; } catch { /* not a URL */ }
      if (!https && !local) return { ok: false, error: key === 'ogImage' ? '"og_image" phải là URL https (hoặc ảnh đã tải lên Lenote: /uploads/...).' : '"canonical_url" phải là URL https đầy đủ.' };
    }
    fields[key] = t;
  }
  return { ok: true, fields };
}

/** A slug the author asked for: lowercase ASCII words joined by "-". */
export const isValidSlug = (s: string) => s.length >= 3 && s.length <= SEO.slugMax && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(s);
