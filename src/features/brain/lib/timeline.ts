/*
 * A project's history drawn like `git log --graph`. Pure: takes rows already read from the DB.
 *
 * The main line is the project itself (records sent outside any session). Each chat session is a
 * branch: it forks off when the session starts and merges back when the client ends it; a session
 * that was never ended stays an open branch. A "commit" is a burst of records sent close together
 * in one session, so a 40-message chat reads as a few commits instead of 40 rows. WARN and ERROR
 * log lines are commits of their own, drawn in red or amber.
 */

export type TimelineInput = {
  sessions: { key: string; title: string | null; startedAt: Date; endedAt: Date | null; lastAt: Date }[];
  records: { id: string; at: Date; session: string | null; kind: string | null; data: unknown }[];
  alerts: { id: string; at: Date; session: string | null; level: 'WARN' | 'ERROR'; message: string; source: string | null }[];
};

type Base = { id: string; at: Date; lane: number };
export type TimelineRow =
  | (Base & { type: 'commit'; session: string | null; text: string | null; count: number; kinds: { kind: string; count: number }[] })
  | (Base & { type: 'alert'; session: string | null; level: 'WARN' | 'ERROR'; message: string; source: string | null })
  | (Base & { type: 'start' | 'end'; session: string });

export type TimelineBranch = {
  session: string;
  title: string | null;
  lane: number;
  /** Index into the branch palette. */
  color: number;
  /** Topmost row drawn on the branch's own lane, or null when the window holds only its merge. */
  first: number | null;
  /** Row where it forks off the main line, or null when that is older than the window. */
  start: number | null;
  /** Row where it merges back, or null while the session is not ended. */
  merge: number | null;
  /** Not ended and active in the last day. */
  open: boolean;
};

export const TIMELINE_LIMITS = { rows: 150, gapMs: 15 * 60_000, openMs: 24 * 3600_000 };

const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim().replace(/\s+/g, ' ') : null);

/** A one-line summary of a record's JSON, read loosely, or null. */
export function recordText(data: unknown): string | null {
  if (typeof data === 'string') return str(data)?.slice(0, 160) ?? null;
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  const d = data as Record<string, unknown>;
  for (const k of ['title', 'summary', 'content', 'text', 'message', 'name', 'status', 'note']) {
    const s = str(d[k]);
    if (s) return s.slice(0, 160);
  }
  return null;
}

/** Rows newest first. Ties: a merge sits above the commits it closes, a fork below them. */
const RANK = { end: 3, commit: 2, alert: 2, start: 1 } as const;

export function buildTimeline(input: TimelineInput, now = new Date()) {
  const items: TimelineRow[] = [];

  // Records → commits: consecutive records of one session (or of the main line) close together in time.
  let cur: Extract<TimelineRow, { type: 'commit' }> | null = null;
  let kinds = new Map<string, number>();
  const flush = () => {
    if (!cur) return;
    cur.kinds = [...kinds].map(([kind, count]) => ({ kind, count })).sort((a, b) => b.count - a.count);
    items.push(cur);
  };
  for (const r of [...input.records].sort((a, b) => a.at.getTime() - b.at.getTime() || a.id.localeCompare(b.id))) {
    if (!cur || cur.session !== r.session || r.at.getTime() - cur.at.getTime() > TIMELINE_LIMITS.gapMs) {
      flush();
      cur = { type: 'commit', id: `c:${r.id}`, at: r.at, lane: 0, session: r.session, text: null, count: 0, kinds: [] };
      kinds = new Map();
    }
    cur.count++;
    cur.at = r.at;
    cur.text ??= recordText(r.data);
    if (r.kind) kinds.set(r.kind, (kinds.get(r.kind) ?? 0) + 1);
  }
  flush();

  for (const a of input.alerts) items.push({ type: 'alert', id: `l:${a.id}`, at: a.at, lane: 0, session: a.session, level: a.level, message: a.message, source: a.source });
  for (const s of input.sessions) {
    items.push({ type: 'start', id: `s:${s.key}`, at: s.startedAt, lane: 0, session: s.key });
    if (s.endedAt) items.push({ type: 'end', id: `e:${s.key}`, at: s.endedAt, lane: 0, session: s.key });
  }

  items.sort((a, b) => b.at.getTime() - a.at.getTime() || RANK[b.type] - RANK[a.type]);
  const rows = items.slice(0, TIMELINE_LIMITS.rows);

  // Branches: where each session sits in the window.
  const meta = new Map(input.sessions.map(s => [s.key, s]));
  const found = new Map<string, TimelineBranch>();
  rows.forEach((r, i) => {
    if (!r.session) return;
    const b = found.get(r.session) ?? {
      session: r.session, title: meta.get(r.session)?.title ?? null, lane: 0, color: 0, first: null, start: null, merge: null,
      open: (() => { const m = meta.get(r.session!); return !!m && !m.endedAt && now.getTime() - m.lastAt.getTime() < TIMELINE_LIMITS.openMs; })(),
    };
    if (r.type === 'end') b.merge = i;
    else {
      b.first ??= i;
      if (r.type === 'start') b.start = i;
    }
    found.set(r.session, b);
  });

  // Lanes: interval partitioning from the bottom up; a lane is reused once the branch on it has merged.
  const branches = [...found.values()];
  const span = (b: TimelineBranch) => ({ top: b.merge ?? b.first ?? 0, bottom: b.start === null ? Infinity : b.start });
  const lanesTop: number[] = []; // per lane (index - 1): top row of the last branch put there
  [...branches].sort((a, b) => span(b).bottom - span(a).bottom || span(b).top - span(a).top).forEach((b, i) => {
    const { top, bottom } = span(b);
    let lane = lanesTop.findIndex(t => t > bottom);
    if (lane === -1) { lane = lanesTop.length; lanesTop.push(top); } else lanesTop[lane] = top;
    b.lane = lane + 1;
    b.color = i;
  });

  for (const r of rows) if (r.session && r.type !== 'end') r.lane = found.get(r.session)!.lane;

  return { rows, branches, lanes: lanesTop.length + 1, more: items.length > rows.length };
}
