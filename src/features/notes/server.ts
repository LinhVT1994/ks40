/*
 * The notebook's contents: everything a member noted on Lenote, in one list. Highlights and notes made in articles,
 * and sticky notes stuck on pages.
 */
import { cache } from 'react';
import { db } from '@/lib/db';
import { Prisma } from '@prisma/client';
import { SAMPLE_THREADS, sampleDrawing, sampleNotes } from './sampleBoard';
import { readDrawing } from './drawing';
import { iconText } from './icons';
import { calendarPath, type CalendarNote, cardRef, pagePath, type BoardPage, lanesPath, LOOSE_LIMIT, looseItem, readLook, lookToKeep, readThreadStyle, threadStyleToKeep, todayIn, type NoteLook, plainText, readBoardSettings, tagsOf, readLaneWidth, readLanes, type BoardSettings, type LaneWidth, NOTE_COLORS, type Lane, type LaneCard, type PageNoteColor } from './lib';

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
  /** A sticky note's look (tape, tilt, lines…), as it is drawn on its page. */
  look?: NoteLook;
  /** Written on its own in the notebook ("Note mới"), on no page: kept in the account, or in a guest's browser. */
  loose?: boolean;
  /** On a status board: the lane it is in, as "✅ Xong". */
  status?: string;
  /** A status board card's id there, as "KHT-12". */
  ref?: string;
  /** Its deadline, "YYYY-MM-DD", or none. */
  due?: string | null;
  /** The #tags written in it, lower case. */
  tags: string[];
  createdAt: string;
  updatedAt: string;
};

export type NotebookBoard = {
  id: string; name: string; emoji: string; count: number;
  /** Where the board is seen, and where its notes are kept (the same for a free board). */
  path: string; notesPath: string;
  kind: 'free' | 'lanes' | 'calendar';
  lanes: Lane[];
  laneWidth: LaneWidth;
  settings: BoardSettings;
};

export { tagsOf };

/** The path the first board's notes are on, and each further board's. */
export const BOARD_PATH = '/notes/board';

/**
 * A member's first board, the first time: the sample notes, their threads and the drawing behind them (sampleBoard.ts), as a guest gets in
 * the browser. Once: the time it was laid is kept (User.notesSampleAt), claimed before anything is written so two
 * requests at once lay one board; thrown away, it doesn't come back. A board with notes on it already is left alone.
 */
export async function laySampleBoard(userId: string): Promise<void> {
  const claimed = await db.user.updateMany({ where: { id: userId, notesSampleAt: null }, data: { notesSampleAt: new Date() } });
  if (!claimed.count) return;
  if (await db.note.count({ where: { userId, path: BOARD_PATH } })) return;
  const today = todayIn();
  const dayAfter = (n: number) => new Date(Date.parse(`${today}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
  await db.$transaction(async tx => {
    const ids = new Map<string, string>();
    // Laid on the server, the board's width unknown: in the middle of one as wide as most are.
    for (const n of sampleNotes()) {
      const made = await tx.note.create({
        data: {
          userId, path: BOARD_PATH, content: n.content, color: n.color, x: n.x, y: n.y, width: n.width, textSize: n.textSize ?? null,
          look: lookToKeep(readLook(n.look)) ?? Prisma.DbNull, due: n.dueIn === undefined ? null : dayAfter(n.dueIn),
        },
        select: { id: true },
      });
      ids.set(n.key, made.id);
    }
    await tx.noteLink.createMany({
      data: SAMPLE_THREADS.map(t => ({ userId, fromId: ids.get(t.from)!, toId: ids.get(t.to)!, style: threadStyleToKeep(readThreadStyle(t.style)) ?? Prisma.DbNull })),
    });
    // What is drawn behind them, unless something is drawn there already.
    const strokes = readDrawing(sampleDrawing());
    await tx.noteDrawing.upsert({ where: { userId_path: { userId, path: BOARD_PATH } }, create: { userId, path: BOARD_PATH, strokes }, update: {} });
  });
}
export const boardPath = (id: string) => `${BOARD_PATH}/${id}`;

/** The member's boards: the first one, always there, then the ones they made. */
export const getBoards = cache(async (userId: string): Promise<NotebookBoard[]> => {
  const [boards, counts] = await Promise.all([
    db.noteBoard.findMany({ where: { userId }, orderBy: { createdAt: 'asc' }, select: { id: true, name: true, emoji: true, kind: true, lanes: true, laneWidth: true, settings: true }, take: 50 }),
    db.note.groupBy({ by: ['path'], where: { userId, OR: [{ path: { startsWith: BOARD_PATH } }, { path: { startsWith: '/notes/lanes/' } }, { path: { startsWith: '/notes/cal/' } }] }, _count: true }),
  ]);
  // A free board counts the notes on all its pages.
  const n = new Map<string, number>();
  for (const c of counts) {
    const at = c.path!.replace(/\/p\/[a-z0-9]+$/, '');
    n.set(at, (n.get(at) ?? 0) + c._count);
  }
  return [
    { id: '', name: 'Bảng note', emoji: '🧷', path: BOARD_PATH, notesPath: BOARD_PATH, kind: 'free' as const, lanes: [], laneWidth: 'auto' as const, settings: readBoardSettings(null), count: n.get(BOARD_PATH) ?? 0 },
    ...boards.map(b => {
      const lanes = b.kind === 'lanes', calendar = b.kind === 'calendar';
      const notesPath = lanes ? lanesPath(b.id) : calendar ? calendarPath(b.id) : boardPath(b.id);
      return {
        id: b.id, name: b.name, emoji: b.emoji, path: boardPath(b.id), notesPath,
        kind: lanes ? 'lanes' as const : calendar ? 'calendar' as const : 'free' as const, lanes: lanes ? readLanes(b.lanes) : [], laneWidth: readLaneWidth(b.laneWidth), settings: readBoardSettings(b.settings), count: n.get(notesPath) ?? 0,
      };
    }),
  ];
});

/** A free board's pages, the first one first. */
export const getBoardPages = cache(async (userId: string, boardPath: string): Promise<BoardPage[]> => {
  const rows = await db.notePage.findMany({ where: { userId, board: boardPath }, orderBy: [{ order: 'asc' }, { createdAt: 'asc' }], select: { id: true, name: true, main: true }, take: 60 });
  const main = rows.find(r => r.main);
  return [
    { id: '', name: main?.name ?? 'Trang 1', path: boardPath },
    ...rows.filter(r => !r.main).map(r => ({ id: r.id, name: r.name, path: pagePath(boardPath, r.id) })),
  ];
});

/** A free board's pages, the one shown (by its id; "" for the first), and how many notes are on it: null when there is no such page. */
export async function boardPageOf(userId: string, board: NotebookBoard, pageId: string) {
  const pages = await getBoardPages(userId, board.notesPath);
  const page = pages.find(p => p.id === pageId);
  if (!page) return null;
  return { pages, page, count: await db.note.count({ where: { userId, path: page.path } }) };
}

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
  const [marks, stickies, loose, boards] = await Promise.all([
    db.articleAnnotation.findMany({
      where: { userId },
      orderBy: { updatedAt: 'desc' },
      select: { id: true, selectedText: true, note: true, color: true, pinned: true, createdAt: true, updatedAt: true, article: { select: { title: true, slug: true } } },
      take: 1000,
    }),
    db.note.findMany({
      where: { userId, path: { not: null } },
      orderBy: { updatedAt: 'desc' },
      select: { id: true, content: true, color: true, path: true, lane: true, number: true, day: true, pinned: true, look: true, due: true, createdAt: true, updatedAt: true },
      take: 1000,
    }),
    db.note.findMany({
      where: { userId, path: null },
      orderBy: { updatedAt: 'desc' },
      select: { id: true, content: true, color: true, pinned: true, due: true, look: true, createdAt: true, updatedAt: true },
      take: LOOSE_LIMIT,
    }),
    getBoards(userId),
  ]);
  const boardNames = new Map(boards.map(b => [b.notesPath, b.name]));
  // Notes on a board's further pages are named after the board and the page.
  const pages = await db.notePage.findMany({ where: { userId, main: false }, select: { id: true, board: true, name: true }, take: 2000 });
  for (const pg of pages) { const name = boardNames.get(pg.board); if (name) boardNames.set(pagePath(pg.board, pg.id), `${name} · ${pg.name}`); }
  // A card on a status board is seen on the board's page, and tells the lane it is in.
  const statusBoards = new Map(boards.filter(b => b.kind === 'lanes').map(b => [b.notesPath, b]));
  const calendars = new Map(boards.filter(b => b.kind === 'calendar').map(b => [b.notesPath, b]));

  // Sticky notes on articles are named after the article.
  const slugs = [...new Set(stickies.map(s => /^\/article\/([^/]+)$/.exec(s.path ?? '')?.[1]).filter(Boolean) as string[])];
  const titles = new Map(
    slugs.length ? (await db.article.findMany({ where: { slug: { in: slugs } }, select: { slug: true, title: true } })).map(a => [a.slug, a.title]) : [],
  );

  const items: NotebookItem[] = [
    ...loose.map(n => looseItem({ ...n, look: n.look as Partial<NoteLook> | null, createdAt: n.createdAt.toISOString(), updatedAt: n.updatedAt.toISOString() })),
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
      // A card on a further page of a status board is named after the board and the page, and links to that page.
      const page = /\/p\/[a-z0-9]+$/.exec(path)?.[0] ?? '';
      const status = statusBoards.get(path.slice(0, path.length - page.length));
      // A note on a calendar is seen on the calendar, at its month, and tells its day.
      const cal = calendars.get(path);
      if (cal && s.day) {
        const [y, m, d] = s.day.split('-');
        return {
          id: s.id, kind: 'sticky' as const, text: s.content, quote: '', color: s.color,
          source: { title: cal.name, href: cal.path }, href: `${cal.path}?m=${y}-${m}&d=${s.day}`, status: `📅 ${Number(d)}/${Number(m)}/${y}`,
          pinned: s.pinned, due: s.due, tags: tagsOf(s.content), createdAt: s.createdAt.toISOString(), updatedAt: s.updatedAt.toISOString(),
        };
      }
      if (status) {
        const lane = status.lanes.find(l => l.id === s.lane);
        return {
          id: s.id, kind: 'sticky' as const, text: s.content, quote: '', color: s.color,
          source: { title: boardNames.get(path) ?? status.name, href: status.path + page }, href: status.path + page, ...(lane && { status: `${iconText(lane.emoji)} ${lane.name}`.trim() }), ...(s.number && { ref: cardRef(status.name, s.number) }),
          pinned: s.pinned, due: s.due, tags: tagsOf(s.content), createdAt: s.createdAt.toISOString(), updatedAt: s.updatedAt.toISOString(),
        };
      }
      return {
        id: s.id, kind: 'sticky' as const, text: s.content, quote: '', color: s.color, look: readLook(s.look),
        source: { title: (slug && titles.get(slug)) || pageTitle(path, boardNames), href: path }, href: path,
        pinned: s.pinned, due: s.due, tags: tagsOf(s.content), createdAt: s.createdAt.toISOString(), updatedAt: s.updatedAt.toISOString(),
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
export async function getLaneCards(userId: string, board: NotebookBoard, path = board.notesPath): Promise<LaneCard[]> {
  const rows = await db.note.findMany({
    where: { userId, path }, orderBy: [{ y: 'asc' }, { createdAt: 'asc' }],
    select: { id: true, lane: true, content: true, color: true, y: true, number: true }, take: 500,
  });
  const ids = new Set(board.lanes.map(l => l.id));
  const first = board.lanes[0]?.id ?? '';
  return rows.map(r => ({
    id: r.id, lane: r.lane && ids.has(r.lane) ? r.lane : first, content: r.content,
    color: (NOTE_COLORS as readonly string[]).includes(r.color) ? (r.color as PageNoteColor) : 'yellow', order: r.y ?? 0, number: r.number,
  }));
}

/** A calendar board's notes, every day of them, in order within each day. */
export async function getCalendarNotes(userId: string, board: NotebookBoard): Promise<CalendarNote[]> {
  const rows = await db.note.findMany({
    where: { userId, path: board.notesPath, day: { not: null } }, orderBy: [{ day: 'asc' }, { y: 'asc' }, { createdAt: 'asc' }],
    select: { id: true, day: true, content: true, color: true, y: true }, take: 2000,
  });
  return rows.map(r => ({
    id: r.id, day: r.day!, content: r.content,
    color: (NOTE_COLORS as readonly string[]).includes(r.color) ? r.color as PageNoteColor : 'yellow', order: r.y ?? 0,
  }));
}
