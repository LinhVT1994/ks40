import { slugify } from '@/lib/slugify';

/** Tags on one prompt: at most this many, each this long. */
export const TAG_LIMITS = { count: 5, length: 30 } as const;

/**
 * Cleans the tags a writer typed: drops a leading #, trims, keeps the first spelling of each slug,
 * skips empty and over-long ones, and keeps at most TAG_LIMITS.count.
 */
export function cleanTags(input: readonly string[]): { name: string; slug: string }[] {
  const out: { name: string; slug: string }[] = [];
  for (const raw of input) {
    const name = raw.replace(/^#+/, '').trim().replace(/\s+/g, ' ');
    if (!name || name.length > TAG_LIMITS.length) continue;
    const slug = slugify(name);
    if (!slug || slug === 'heading' || out.some(t => t.slug === slug)) continue;
    out.push({ name, slug });
    if (out.length === TAG_LIMITS.count) break;
  }
  return out;
}
