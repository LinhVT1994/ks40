/** Limits for a team, shared by the form and the server check. */
export const TEAM_LIMITS = {
  name: 120,
  description: 240,
  outcome: 200,
  /** Bots in one team. */
  minMembers: 2,
  maxMembers: 8,
  memberName: 60,
  memberRole: 160,
  memberPrompt: 6000,
  memberHandoff: 300,
  /** Cross-talk: messages between bots besides the relay. */
  links: 16,
  linkWhen: 200,
  /** How many times two bots may message each other before the team goes on. */
  rounds: 2,
  /** Teams one member may have waiting for review at once. */
  pending: 10,
} as const;

/** A point on the team's graph, as fractions of the canvas. */
export type GraphPt = { x: number; y: number };
/** Where the user and the result sit on the graph, when the author moved them. */
export type TeamLayout = { start?: GraphPt | null; end?: GraphPt | null };

const frac = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1;
/** A point kept from the client, or null when it is not a proper one. */
export const cleanPt = (p: unknown): GraphPt | null =>
  p && typeof p === 'object' && frac((p as GraphPt).x) && frac((p as GraphPt).y) ? { x: (p as GraphPt).x, y: (p as GraphPt).y } : null;
/** The stored layout read back, whatever shape the JSON has. */
export const readLayout = (v: unknown): TeamLayout => (v && typeof v === 'object' ? { start: cleanPt((v as TeamLayout).start), end: cleanPt((v as TeamLayout).end) } : {});

/** A bot that may message another besides the relay: `from` and `to` are the bots' places in the team. */
export type TeamLink = { from: number; to: number; when: string };

/**
 * The links read back or sent in, kept only when proper: two different bots of a team of `n`, a reason, no pair
 * twice. Returns an error message for the form instead when `strict`.
 */
export function cleanLinks(v: unknown, n: number, strict = false): TeamLink[] | string {
  if (v == null) return [];
  if (!Array.isArray(v)) return strict ? 'Danh sách trao đổi không hợp lệ.' : [];
  if (strict && v.length > TEAM_LIMITS.links) return `Một đội có tối đa ${TEAM_LIMITS.links} đường trao đổi.`;
  const out: TeamLink[] = [];
  for (const l of v) {
    const from = (l as TeamLink)?.from, to = (l as TeamLink)?.to;
    const when = typeof (l as TeamLink)?.when === 'string' ? (l as TeamLink).when.trim() : '';
    const ok = Number.isInteger(from) && Number.isInteger(to) && from >= 0 && to >= 0 && from < n && to < n && from !== to;
    if (!ok) { if (strict) return 'Có một đường trao đổi nối sai bot.'; continue; }
    if (!when) { if (strict) return `Bot ${from + 1} → Bot ${to + 1}: ghi khi nào thì nhắn.`; continue; }
    if (when.length > TEAM_LIMITS.linkWhen) { if (strict) return `Bot ${from + 1} → Bot ${to + 1}: lý do tối đa ${TEAM_LIMITS.linkWhen} ký tự.`; continue; }
    if (out.some(o => o.from === from && o.to === to)) { if (strict) return `Bot ${from + 1} → Bot ${to + 1} bị lặp.`; continue; }
    out.push({ from, to, when });
  }
  return out.slice(0, TEAM_LIMITS.links);
}

/** The stored links, for showing: whatever is not proper is left out. */
export const readLinks = (v: unknown, n: number) => cleanLinks(v, n) as TeamLink[];

/** Slugs taken by the section's own pages (/tools/teams/new, /tools/teams/mine). */
export const RESERVED_SLUGS = new Set(['new', 'mine', 'edit']);
