/*
 * Hashtags in feed posts: #BIM, #Revit, #xâydựng. A tag is a # right after a space or the start of a line (so links like
 * page#section don't count), then letters, digits or _. It is kept as a slug folded to lowercase ASCII, so #BIM, #bim
 * and #Bím are one tag; the post shows it as written.
 */

export const HASHTAG_RE = /(^|[^\p{L}\p{N}_&/#])#([\p{L}\p{N}_]{1,40})/gu;
export const MAX_TAGS = 10;

/** "#XâyDựng" → "xaydung": lowercase, without Vietnamese accents. Empty when nothing is left. */
export function tagSlug(raw: string): string {
  return raw.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase().replace(/[^a-z0-9_]/g, '');
}

/** The tags of a post, in order, without repeats; a tag of digits only (#1, #2024) is a number, not a tag. */
export function extractHashtags(content: string): string[] {
  const seen = new Set<string>();
  // Code is not prose: tags inside `code` or ``` blocks don't count.
  const prose = content.replace(/```[\s\S]*?```/g, ' ').replace(/`[^`\n]*`/g, ' ');
  for (const m of prose.matchAll(HASHTAG_RE)) {
    const slug = tagSlug(m[2]);
    if (slug && !/^\d+$/.test(slug)) seen.add(slug);
    if (seen.size >= MAX_TAGS) break;
  }
  return [...seen];
}
