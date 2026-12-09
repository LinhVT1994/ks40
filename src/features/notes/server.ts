/*
 * The notebook's contents: everything a member noted on Lenote, in one list. Highlights and notes made in articles,
 * and sticky notes stuck on pages.
 */
import { cache } from 'react';
import { db } from '@/lib/db';
import { lanesPath, plainText, readLaneWidth, readLanes, type LaneWidth, NOTE_COLORS, type Lane, type LaneCard, type PageNoteColor } from './lib';

export type NotebookKind = 'note' | 'highlight' | 'sticky';

export type NotebookItem = {
  id: string;
  kind: NotebookKind;
  /** What the member wrote; empty for a bare highlight. */
  text: string;
  /** The passage it is about, for highlights and notes in an article. */
  quote: string;
  color: string;
  /** Where it was made, and the link back to the very spot. */
  source: { title: string; href: string };
  href: string;
  /** Kept at the top of the notebook. */
  pinned: boolean;
  /** On a status board: the lane it is in, as "✅ Xong". */
  status?: string;
  /** The #tags written in it, lower case. */
  tags: string[];
  createdAt: string;
  updatedAt: string;
};

export type NotebookBoard = {
  id: string; name: string; emoji: string; count: number;
  /** Where the board is seen, and where its notes are kept (the same for a free board). */
  path: string; notesPath: string;
  kind: 'free' | 'lanes';
  lanes: Lane[];
  laneWidth: LaneWidth;
};

/** The #tags in a note's text: letters, digits, _ and -, kept in lower case, each once. */
export function tagsOf(text: string): string[] {
  const out = new Set<string>();
  for (const m of text.matchAll(/(?:^|[\s(])#([\p{L}\p{N}_-]{1,32})/gu)) out.add(m[1].toLowerCase());
  return [...out];
}

/** The path the first board's notes are on, and each further board's. */
export const BOARD_PATH = '/notes/board';
export const boardPath = (id: string) => `${BOARD_PATH}/${id}`;

/** The member's boards: the first one, always there, then the ones they made. */
export const getBoards = cache(async (userId: string): Promise<NotebookBoard[]> => {
  const [boards, counts] = await Promise.all([
    db.noteBoard.findMany({ where: { userId }, orderBy: { createdAt: 'asc' }, select: { id: true, name: true, emoji: true, kind: true, lanes: true, laneWidth: true }, take: 50 }),
    db.note.groupBy({ by: ['path'], where: { userId, OR: [{ path: { startsWith: BOARD_PATH } }, { path: { startsWith: '/notes/lanes/' } }] }, _count: true }),
  ]);
  const n = new Map(counts.map(c => [c.path, c._count]));
  return [
    { id: '', name: 'Bảng note', emoji: '🧷', path: BOARD_PATH, notesPath: BOARD_PATH, kind: 'free' as const, lanes: [], laneWidth: 'auto' as const, count: n.get(BOARD_PATH) ?? 0 },
    ...boards.map(b => {
      const lanes = b.kind === 'lanes';
      const notesPath = lanes ? lanesPath(b.id) : boardPath(b.id);
      return {
        id: b.id, name: b.name, emoji: b.emoji, path: boardPath(b.id), notesPath,
        kind: lanes ? 'lanes' as const : 'free' as const, lanes: lanes ? readLanes(b.lanes) : [], laneWidth: readLaneWidth(b.laneWidth), count: n.get(notesPath) ?? 0,
      };
    }),
  ];
});

/** A readable name for a page a sticky note is on, when it is not an article. */
function pageTitle(path: string, boards: Map<string, string>): string {
  if (path === '/') return 'Trang chủ';
  if (boards.has(path)) return boards.get(path)!;
  const [first, ...rest] = path.split('/').filter(Boolean);
  const names: Record<string, string> = {
    explore: 'Khám phá', books: 'Sách', glossary: 'Thuật ngữ', tools: 'Tiện ích', shop: 'Cửa hàng', topic: 'Chủ đề',
    topics: 'Chủ đề', authors: 'Thành viên', bookmarks: 'Bài viết đã lưu', history: 'Lịch sử đọc', shorts: 'Shorts', notes: 'Sổ note',
  };
  const head = names[first] ?? (first.startsWith('@') ? `Trang của ${first}` : first);
  return rest.length ? `${head} · ${decodeURIComponent(rest.join(' / ')).replace(/-/g, ' ')}` : head;
}

/** Fetched once per request: the notebook's frame and its page both read it. */
export const getNotebook = cache(async (userId: string): Promise<NotebookItem[]> => {
  const [marks, stickies, boards] = await Promise.all([
    db.articleAnnotation.findMany({
      where: { userId },
      orderBy: { updatedAt: 'desc' },
      select: { id: true, selectedText: true, note: true, color: true, pinned: true, createdAt: true, updatedAt: true, article: { select: { title: true, slug: true } } },
      take: 1000,
    }),
    db.note.findMany({
      where: { userId, path: { not: null } },
      orderBy: { updatedAt: 'desc' },
      select: { id: true, content: true, color: true, path: true, lane: true, pinned: true, createdAt: true, updatedAt: true },
      take: 1000,
    }),
    getBoards(userId),
  ]);
  const boardNames = new Map(boards.map(b => [b.notesPath, b.name]));
  // A card on a status board is seen on the board's page, and tells the lane it is in.
  const statusBoards = new Map(boards.filter(b => b.kind === 'lanes').map(b => [b.notesPath, b]));

  // Sticky notes on articles are named after the article.
  const slugs = [...new Set(stickies.map(s => /^\/article\/([^/]+)$/.exec(s.path ?? '')?.[1]).filter(Boolean) as string[])];
  const titles = new Map(
    slugs.length ? (await db.article.findMany({ where: { slug: { in: slugs } }, select: { slug: true, title: true } })).map(a => [a.slug, a.title]) : [],
  );

  const items: NotebookItem[] = [
    ...marks.map(m => {
      const href = `/article/${m.article.slug}`;
      return {
        id: m.id, kind: (m.note?.trim() ? 'note' : 'highlight') as NotebookKind, text: m.note ?? '', quote: m.selectedText, color: m.color,
        source: { title: m.article.title, href }, href: `${href}?noteId=${m.id}`,
        pinned: m.pinned, tags: tagsOf(plainText(m.note ?? '')), createdAt: m.createdAt.toISOString(), updatedAt: m.updatedAt.toISOString(),
      };
    }),
    ...stickies.map(s => {
      const path = s.path!;
      const slug = /^\/article\/([^/]+)$/.exec(path)?.[1];
      const status = statusBoards.get(path);
      if (status) {
        const lane = status.lanes.find(l => l.id === s.lane);
        return {
          id: s.id, kind: 'sticky' as const, text: s.content, quote: '', color: s.color,
          source: { title: status.name, href: status.path }, href: status.path, ...(lane && { status: `${lane.emoji} ${lane.name}` }),
          pinned: s.pinned, tags: tagsOf(s.content), createdAt: s.createdAt.toISOString(), updatedAt: s.updatedAt.toISOString(),
        };
      }
      return {
        id: s.id, kind: 'sticky' as const, text: s.content, quote: '', color: s.color,
        source: { title: (slug && titles.get(slug)) || pageTitle(path, boardNames), href: path }, href: path,
        pinned: s.pinned, tags: tagsOf(s.content), createdAt: s.createdAt.toISOString(), updatedAt: s.updatedAt.toISOString(),
      };
    }),
  ];
  return items.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
});

export type NotebookSummary = {
  total: number;
  kinds: Record<NotebookKind, number>;
  colors: Record<string, number>;
  /** Where most notes were made, most first. */
  sources: { title: string; href: string; count: number }[];
  pinned: number;
  /** The #tags used, most used first. */
  tags: { tag: string; count: number }[];
  /** Notes made each day of the last weeks (YYYY-MM-DD in Vietnam's time), and the days in a row up to today. */
  activity: Record<string, number>;
  streak: number;
  /** Today, as the activity counts days. */
  today: string;
};

/** A day as written in Vietnam (UTC+7), where Lenote's members are. */
export const vnDay = (d: Date | string) => new Date(new Date(d).getTime() + 7 * 3600_000).toISOString().slice(0, 10);

/** What the notebook's sidebar counts. */
export function summarize(items: NotebookItem[]): NotebookSummary {
  const kinds: Record<NotebookKind, number> = { note: 0, highlight: 0, sticky: 0 };
  const colors: Record<string, number> = {};
  const sources = new Map<string, { title: string; href: string; count: number }>();
  const tags = new Map<string, number>();
  const activity: Record<string, number> = {};
  let pinned = 0;
  for (const i of items) {
    if (i.pinned) pinned++;
    for (const t of i.tags) tags.set(t, (tags.get(t) ?? 0) + 1);
    const d = vnDay(i.createdAt);
    activity[d] = (activity[d] ?? 0) + 1;
    kinds[i.kind]++;
    colors[i.color] = (colors[i.color] ?? 0) + 1;
    const s = sources.get(i.source.href) ?? { title: i.source.title, href: i.source.href, count: 0 };
    s.count++;
    sources.set(i.source.href, s);
  }
  // The streak counts back from today, or from yesterday when nothing is written yet today.
  let streak = 0;
  const day = new Date(Date.now());
  if (!activity[vnDay(day)]) day.setUTCDate(day.getUTCDate() - 1);
  while (activity[vnDay(day)]) { streak++; day.setUTCDate(day.getUTCDate() - 1); }
  return {
    total: items.length, kinds, colors, sources: [...sources.values()].sort((a, b) => b.count - a.count).slice(0, 8),
    pinned, tags: [...tags].map(([tag, count]) => ({ tag, count })).sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag)).slice(0, 16),
    activity, streak, today: vnDay(new Date()),
  };
}

/**
 * Today's review: a few passages the member highlighted or noted, to see again. The same ones all day, others
 * tomorrow; those not seen in a while come first, so the whole notebook comes round in turn.
 */
export function dailyReview(items: NotebookItem[], userId: string, today = vnDay(new Date()), size = 3): NotebookItem[] {
  const pool = items.filter(i => i.quote || plainText(i.text).length > 12);
  if (pool.length <= size) return pool;
  // A number from the day and the member, the same all day.
  let seed = 0;
  for (const ch of `${today}:${userId}`) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0;
  const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
  // Older notes weigh more: a passage noted long ago is the one worth seeing again.
  const now = Date.now();
  const weighed = pool.map(i => ({ i, w: rand() * Math.log2(2 + (now - new Date(i.updatedAt).getTime()) / 86_400_000) }));
  return weighed.sort((a, b) => b.w - a.w).slice(0, size).map(x => x.i);
}

/** A status board's cards, lane by lane in their order. Cards in a lane that is gone are shown in the first. */
export async function getLaneCards(userId: string, board: NotebookBoard): Promise<LaneCard[]> {
  const rows = await db.note.findMany({
    where: { userId, path: board.notesPath }, orderBy: [{ y: 'asc' }, { createdAt: 'asc' }],
    select: { id: true, lane: true, content: true, color: true, y: true }, take: 500,
  });
  const ids = new Set(board.lanes.map(l => l.id));
  const first = board.lanes[0]?.id ?? '';
  return rows.map(r => ({
    id: r.id, lane: r.lane && ids.has(r.lane) ? r.lane : first, content: r.content,
    color: (NOTE_COLORS as readonly string[]).includes(r.color) ? (r.color as PageNoteColor) : 'yellow', order: r.y ?? 0,
  }));
}
