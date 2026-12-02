import { slugify } from '@/lib/slugify';

/* Validation for articles written through MCP. The write page has its own form checks; these are the API's. */

export const ARTICLE_LIMITS = {
  title: [5, 200],
  summary: [0, 500],
  content: [50, 200_000],
  tags: 10,
  tag: [1, 40],
} as const;

export type ArticleFields = { title?: string; summary?: string; content?: string; topic?: string; tags?: string[] };
export type Parsed = { ok: true; fields: ArticleFields } | { ok: false; error: string };

const str = (v: unknown, key: string, [min, max]: readonly [number, number]): string | { error: string } => {
  if (typeof v !== 'string') return { error: `"${key}" phải là chuỗi.` };
  const s = key === 'content' ? v.replace(/\r\n/g, '\n').trim() : v.replace(/\s+/g, ' ').trim();
  if (s.length < min) return { error: `"${key}" cần ít nhất ${min} ký tự.` };
  if (s.length > max) return { error: `"${key}" dài tối đa ${max.toLocaleString('vi-VN')} ký tự.` };
  return s;
};

/** Check the fields present in `args`. With `requireAll`, title, content and topic must be given (a new draft). */
export function parseArticleFields(args: Record<string, unknown>, requireAll: boolean): Parsed {
  const fields: ArticleFields = {};
  for (const key of ['title', 'summary', 'content'] as const) {
    if (args[key] === undefined || args[key] === null) continue;
    const r = str(args[key], key, ARTICLE_LIMITS[key]);
    if (typeof r !== 'string') return { ok: false, error: r.error };
    fields[key] = r;
  }
  if (args.topic !== undefined && args.topic !== null) {
    if (typeof args.topic !== 'string' || !args.topic.trim()) return { ok: false, error: '"topic" phải là slug chủ đề (xem list_topics).' };
    fields.topic = args.topic.trim();
  }
  if (args.tags !== undefined && args.tags !== null) {
    if (!Array.isArray(args.tags)) return { ok: false, error: '"tags" phải là mảng chuỗi.' };
    const tags: string[] = [];
    for (const t of args.tags) {
      const r = str(t, 'tags[]', ARTICLE_LIMITS.tag);
      if (typeof r !== 'string') return { ok: false, error: r.error };
      if (!tags.some(x => x.toLowerCase() === r.toLowerCase())) tags.push(r);
    }
    if (tags.length > ARTICLE_LIMITS.tags) return { ok: false, error: `Tối đa ${ARTICLE_LIMITS.tags} thẻ.` };
    fields.tags = tags;
  }
  if (requireAll) {
    const missing = (['title', 'content', 'topic'] as const).filter(k => fields[k] === undefined);
    if (missing.length) return { ok: false, error: `Thiếu ${missing.map(k => `"${k}"`).join(', ')}.` };
  } else if (Object.keys(fields).length === 0) {
    return { ok: false, error: 'Không có gì để cập nhật.' };
  }
  return { ok: true, fields };
}

/** Minutes to read at about 200 words a minute, at least 1. */
export const readTimeOf = (content: string) => Math.max(1, Math.round(content.split(/\s+/).filter(Boolean).length / 200));

/** A URL slug from the title; the caller makes it unique. */
export const baseSlug = (title: string) => {
  const s = slugify(title).slice(0, 80).replace(/-+$/, '');
  return s && s !== 'heading' ? s : 'bai-viet';
};
