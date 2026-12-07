/*
 * Mentions in feed posts and comments: @linhvu. A mention is an @ right after a space or the start of a line (so emails
 * like a@b.com don't count), then a username as Lenote allows it: 3–30 of a–z, 0–9, _ and -.
 */

export const MENTION_RE = /(^|[^\p{L}\p{N}_@/.])@([a-z0-9_-]{3,30})(?![a-z0-9_-])/giu;
/** At most this many people are notified from one post or comment. */
export const MAX_MENTIONS = 10;

/** The usernames mentioned, lowercase, in order, without repeats; code is not prose. */
export function extractMentions(content: string): string[] {
  const seen = new Set<string>();
  const prose = content.replace(/```[\s\S]*?```/g, ' ').replace(/`[^`\n]*`/g, ' ');
  for (const m of prose.matchAll(MENTION_RE)) {
    seen.add(m[2].toLowerCase());
    if (seen.size >= MAX_MENTIONS) break;
  }
  return [...seen];
}
