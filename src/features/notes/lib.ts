/** Sticky notes: their colours, limits and shape, shared by the server and the page. */

export const NOTE_COLORS = ['yellow', 'pink', 'blue', 'green', 'purple'] as const;
export type PageNoteColor = (typeof NOTE_COLORS)[number];

export const PAGE_NOTE_LIMITS = {
  content: 2000,
  /** Notes one member may stick on one page. */
  perPage: 30,
  path: 300,
  /** How far down a page a note may sit, in pixels. */
  maxY: 200_000,
} as const;

/** A note on a page: `x` is a fraction of the page's width, `y` pixels from its top. */
export type PageNote = { id: string; content: string; color: PageNoteColor; x: number; y: number; collapsed: boolean; width: number; height: number | null; textSize: TextSize; look: NoteLook;
  /** Its deadline, "YYYY-MM-DD", or none. */
  due: string | null };

/** The window event that sticks a new note on the page being read. */
export const ADD_NOTE_EVENT = 'lenote:add-sticky-note';

/** The paper of each colour: sticky notes, margin notes and the notebook share it. Highlight colours map onto it. */
export const PAPER: Record<PageNoteColor, { bg: string; strip: string; dot: string; ink: string; tape: string; emoji: string; name: string }> = {
  yellow: { bg: '#fff6b3', strip: '#fde96b', dot: '#facc15', ink: '#4a3f00', tape: '#f9a8d4', emoji: '🌼', name: 'Vàng hoa cúc' },
  pink:   { bg: '#ffd9e6', strip: '#ffbcd2', dot: '#f472b6', ink: '#5b1530', tape: '#93c5fd', emoji: '🌸', name: 'Hồng anh đào' },
  blue:   { bg: '#d6ebff', strip: '#b5daff', dot: '#60a5fa', ink: '#0f2e52', tape: '#fde047', emoji: '💧', name: 'Xanh giọt nước' },
  green:  { bg: '#d7f5dc', strip: '#b4ebbd', dot: '#4ade80', ink: '#123d1c', tape: '#c4b5fd', emoji: '🍀', name: 'Xanh cỏ bốn lá' },
  purple: { bg: '#e9dcff', strip: '#d6c2ff', dot: '#a78bfa', ink: '#2e1659', tape: '#86efac', emoji: '🔮', name: 'Tím pha lê' },
};
export const paperOf = (color: string | null | undefined) => PAPER[(NOTE_COLORS as readonly string[]).includes(color ?? '') ? (color as PageNoteColor) : 'yellow'];

/** A note's text for a short preview: Markdown marks and HTML tags taken out. */
export const plainText = (s: string | null | undefined) =>
  (s ?? '').replace(/<\/?(?:b|i|u|s|span|mark|strong|em|font)\b[^>]*>/g, '').replace(/<[^>]+>/g, ' ')
    // Markdown marks, but not a #tag or a word_with_underscores: headings lose their #s, emphasis its _s.
    .replace(/^\s{0,3}#{1,6}\s+/gm, '').replace(/(^|[^\p{L}\p{N}])_{1,2}([^_\n]+)_{1,2}(?![\p{L}\p{N}])/gu, '$1$2').replace(/[*`>~]+/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\s+/g, ' ').trim()
    // Formatted notes keep their text's <, > and & written as entities.
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');

/** A note's own small lean, from its id: the same every time it is drawn, different from its neighbours. */
export function tiltOf(id: string, max = 2.2): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0;
  return Math.round(((Math.abs(h) % 1000) / 1000 * 2 - 1) * max * 10) / 10;
}

/** A few cheerful prompts for an empty note. */
export const NOTE_PROMPTS = ['Ghi gì đó nè…', 'Ý tưởng hay ho? ✨', 'Nhớ làm gì đây…', 'Chỗ này đáng nhớ vì…', 'Viết vu vơ cũng được 🙂'];

/** The emojis a board of one's own can wear. */
export const BOARD_EMOJIS = ['📌', '💡', '✅', '📚', '🎯', '🧪', '🌱', '🔥', '🎨', '🧠'];

/* ── Status boards: cards in lanes ─────────────────────────────────────────────────────────────────────── */

export type Lane = { id: string; name: string; emoji: string };
export type LaneCard = { id: string; lane: string; content: string; color: PageNoteColor; order: number; number: number | null };

/** The kinds of board, and the lanes a new status board starts with. */
export const BOARD_TEMPLATES = [
  { key: 'free', name: 'Bảng tự do', emoji: '🧷', hint: 'Dán note đâu cũng được', lanes: null },
  { key: 'status', name: 'Theo trạng thái', emoji: '🗂️', hint: 'Cần làm · Đang làm · Xong', lanes: [
    { id: 'todo', name: 'Cần làm', emoji: '📝' }, { id: 'doing', name: 'Đang làm', emoji: '⏳' }, { id: 'done', name: 'Xong', emoji: '✅' }] },
  { key: 'writing', name: 'Viết bài', emoji: '✍️', hint: 'Ý tưởng · Nháp · Chờ duyệt · Đã đăng', lanes: [
    { id: 'idea', name: 'Ý tưởng', emoji: '💡' }, { id: 'draft', name: 'Nháp', emoji: '📝' }, { id: 'review', name: 'Chờ duyệt', emoji: '👀' }, { id: 'live', name: 'Đã đăng', emoji: '🚀' }] },
  { key: 'reading', name: 'Đọc sách', emoji: '📚', hint: 'Muốn đọc · Đang đọc · Đã đọc', lanes: [
    { id: 'want', name: 'Muốn đọc', emoji: '🔖' }, { id: 'reading', name: 'Đang đọc', emoji: '📖' }, { id: 'read', name: 'Đã đọc', emoji: '🎉' }] },
  { key: 'calendar', name: 'Lịch', emoji: '📅', hint: 'Gắn note vào từng ngày', lanes: null },
] as const satisfies readonly { key: string; name: string; emoji: string; hint: string; lanes: readonly Lane[] | null }[];
export type BoardTemplate = (typeof BOARD_TEMPLATES)[number]['key'];

export const LANE_EMOJIS = ['📝', '⏳', '✅', '💡', '👀', '🚀', '🔖', '📖', '🎉', '🔥', '🧊', '❓', '🚧', '⭐'];
export const LANE_LIMITS = { lanes: 8, name: 30 };

/** The lanes kept on a board, read safely: anything that is not a list of lanes is none. */
export function readLanes(v: unknown): Lane[] {
  if (!Array.isArray(v)) return [];
  return v.flatMap(l => (l && typeof l === 'object' && typeof (l as Lane).id === 'string' && typeof (l as Lane).name === 'string'
    ? [{ id: (l as Lane).id.slice(0, 40), name: (l as Lane).name.slice(0, LANE_LIMITS.name), emoji: typeof (l as Lane).emoji === 'string' ? (l as Lane).emoji : '📝' }] : []))
    .slice(0, LANE_LIMITS.lanes);
}

/** Where a status board's cards are kept (a page of their own, not one sticky notes float on). */
export const lanesPath = (boardId: string) => `/notes/lanes/${boardId}`;

/** Where a calendar board's notes are kept. */
export const calendarPath = (boardId: string) => `/notes/cal/${boardId}`;

/** A note on a calendar board. `day` is "YYYY-MM-DD"; `order` its place among that day's notes. */
export type CalendarNote = { id: string; day: string; content: string; color: PageNoteColor; order: number };
export const CALENDAR_LIMITS = { notes: 2000, perDay: 50 } as const;
export const WEEKDAYS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'] as const;

/** Whether a string is a real day, "YYYY-MM-DD" (years 1970 to 2200). */
export function isDay(v: unknown): v is string {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const [y, m, d] = v.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  return y >= 1970 && y <= 2200 && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}
const pad = (n: number) => String(n).padStart(2, '0');
export const dayOf = (y: number, m: number, d: number) => { const t = new Date(Date.UTC(y, m, d)); return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`; };
/** Today in Việt Nam, as "YYYY-MM-DD". */
export const todayIn = (tz = 'Asia/Ho_Chi_Minh', now = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
/** A deadline as kept: a real day, or none. */
export const readDue = (v: unknown): string | null => (isDay(v) ? v : null);

/**
 * How near a deadline is, said as a person would: "Quá hạn 2 ngày", "Hạn hôm nay", "Còn 3 ngày", "Hạn 24/12". `tone`
 * says how to colour it: past it, due within two days, or later.
 */
export function dueOf(due: string | null | undefined, today = todayIn()): { label: string; tone: 'late' | 'soon' | 'later'; days: number } | null {
  if (!isDay(due) || !isDay(today)) return null;
  const days = Math.round((Date.parse(`${due}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
  const [y, m, d] = due.split('-').map(Number);
  const label = days < 0 ? `Quá hạn ${-days} ngày`
    : days === 0 ? 'Hạn hôm nay'
    : days === 1 ? 'Hạn ngày mai'
    : days <= 7 ? `Còn ${days} ngày`
    : `Hạn ${d}/${m}${y === Number(today.slice(0, 4)) ? '' : `/${y}`}`;
  return { label, tone: days < 0 ? 'late' : days <= 2 ? 'soon' : 'later', days };
}

/** The month a day is in: [year, month 0–11]. */
export const monthOf = (day: string): [number, number] => [Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1];
/** The 6 weeks (Monday first) a month is shown in: 42 days, some from the months either side. */
export function monthGrid(y: number, m: number): string[] {
  const first = new Date(Date.UTC(y, m, 1)).getUTCDay(); // 0 Sunday
  const back = (first + 6) % 7;
  return Array.from({ length: 42 }, (_, i) => dayOf(y, m, 1 - back + i));
}

/** The order for a card put at `index` among a lane's other cards (in order): halfway between its neighbours. */
export function laneOrderAt(others: { order: number }[], index: number): number {
  const before = others[index - 1]?.order, after = others[index]?.order;
  if (before === undefined && after === undefined) return 1;
  if (before === undefined) return after! - 1;
  if (after === undefined) return before + 1;
  return (before + after) / 2;
}

/** How wide a status board's lanes are: "auto" shares the board's width among them; the others are fixed, and scroll. */
export const LANE_WIDTHS = [
  { key: 'auto', name: 'Tự giãn', px: 0 },
  { key: 'narrow', name: 'Hẹp', px: 240 },
  { key: 'normal', name: 'Vừa', px: 300 },
  { key: 'wide', name: 'Rộng', px: 380 },
] as const;
export type LaneWidth = (typeof LANE_WIDTHS)[number]['key'];
export const readLaneWidth = (v: unknown): LaneWidth => (LANE_WIDTHS.some(w => w.key === v) ? v as LaneWidth : 'auto');

/** Fired by StickyNotes (detail: how many notes this page holds), so a board can tell whether it is empty. */
export const NOTES_COUNT_EVENT = 'lenote:page-notes-count';
/** A box dragged over a board, in window pixels: the drawing on it picks its marks in the box too (`add`: to those picked). */
export const MARQUEE_EVENT = 'lenote:board-marquee';
export type MarqueeDetail = { l: number; t: number; r: number; b: number; add: boolean };
/** A box dragged with the drawing's picking tool (window pixels): the notes it touches are picked too. */
export const NOTES_PICK_EVENT = 'lenote:board-pick-notes';
/** How many marks of the drawing are picked (detail: a number), so a picked note dragged takes them along. */
export const MARKS_PICKED_EVENT = 'lenote:board-marks-picked';
/**
 * Picked notes and picked marks are moved together: a step of a drag (pixels) begun on one of them, told to the
 * other (`from` says which began it), and its end (`done`), when what was moved is kept.
 */
export const GROUP_NUDGE_EVENT = 'lenote:board-nudge';
export type GroupNudge = { from: 'notes' | 'marks'; dx: number; dy: number; done?: boolean };

/* ── Sizes ─────────────────────────────────────────────────────────────────────────────────────────────── */
/** How big a note's text is written: px and line height (a sticky note's ruled lines follow it). */
export const TEXT_SIZES = [
  { key: 's', name: 'Nhỏ', px: 15, line: 22 },
  { key: 'm', name: 'Vừa', px: 19, line: 26 },
  { key: 'l', name: 'Lớn', px: 23, line: 31 },
  { key: 'xl', name: 'Rất lớn', px: 29, line: 38 },
] as const;
export type TextSize = (typeof TEXT_SIZES)[number]['key'];
export const readTextSize = (v: unknown, fallback: TextSize = 'm'): TextSize => (TEXT_SIZES.some(t => t.key === v) ? v as TextSize : fallback);
export const textSizeOf = (k: TextSize) => TEXT_SIZES.find(t => t.key === k)!;

/** A sticky note's width: dragged at its corner between these, or picked from the sizes. */
export const NOTE_WIDTH = { min: 190, max: 480, usual: 248 } as const;
export const NOTE_WIDTHS = [
  { key: 's', name: 'Nhỏ', px: 200 }, { key: 'm', name: 'Vừa', px: 248 }, { key: 'l', name: 'Lớn', px: 320 }, { key: 'xl', name: 'Rất lớn', px: 400 },
] as const;
/** A note's writing space, when its height is set by hand. */
export const NOTE_HEIGHT = { min: 60, max: 720 } as const;
export const readNoteHeight = (v: unknown): number | null =>
  typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.round(Math.min(NOTE_HEIGHT.max, Math.max(NOTE_HEIGHT.min, v))) : null;
export const readNoteWidth = (v: unknown): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.round(Math.min(NOTE_WIDTH.max, Math.max(NOTE_WIDTH.min, v))) : NOTE_WIDTH.usual;

/** A status board's cards: how big their text is, how much room inside them, and how far apart. */
export const CARD_PADS = [{ key: 'compact', name: 'Gọn' }, { key: 'normal', name: 'Vừa' }, { key: 'roomy', name: 'Thoáng' }] as const;
export const CARD_GAPS = [{ key: 'tight', name: 'Sát', px: 6 }, { key: 'normal', name: 'Vừa', px: 12 }, { key: 'loose', name: 'Thưa', px: 22 }] as const;
export type CardPad = (typeof CARD_PADS)[number]['key'];
export type CardGap = (typeof CARD_GAPS)[number]['key'];
/** How a board looks, kept with it: its cards' text, padding and gaps, and a calendar's view (by month or by week). */
export type BoardSettings = { text: TextSize; pad: CardPad; gap: CardGap; view: 'month' | 'week' };
export const DEFAULT_BOARD_SETTINGS: BoardSettings = { text: 'm', pad: 'normal', gap: 'normal', view: 'month' };
export function readBoardSettings(v: unknown): BoardSettings {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  return {
    text: readTextSize(o.text, DEFAULT_BOARD_SETTINGS.text),
    pad: CARD_PADS.some(p => p.key === o.pad) ? o.pad as CardPad : DEFAULT_BOARD_SETTINGS.pad,
    gap: CARD_GAPS.some(g => g.key === o.gap) ? o.gap as CardGap : DEFAULT_BOARD_SETTINGS.gap,
    view: o.view === 'week' ? 'week' : 'month',
  };
}

/** The ways a free board's notes can be laid out again (StickyNotes does it, asked by this window event). */
export const ARRANGE_EVENT = 'lenote:arrange-notes';
export const ARRANGEMENTS = [
  { key: 'grid', name: 'Xếp lưới', hint: 'Thẳng hàng, sát nhau' },
  { key: 'spread', name: 'Giãn thoáng', hint: 'Cách xa, nghiêng nhẹ như dán tay' },
  { key: 'colors', name: 'Theo màu', hint: 'Mỗi màu một cột' },
  { key: 'stack', name: 'Xếp chồng', hint: 'Chồng so le ở góc trái' },
] as const;
export type Arrangement = (typeof ARRANGEMENTS)[number]['key'];

/** Where each note goes in an arrangement: x as a fraction of the board's width, y in pixels. Pure, for tests. */
export function arrange(notes: { id: string; color: PageNoteColor; width: number; height: number; x: number; y: number }[], how: Arrangement, boardW: number, top = 180): { id: string; x: number; y: number }[] {
  const margin = 40;
  const ordered = [...notes].sort((a, b) => a.y - b.y || a.x - b.x);
  const place = (list: typeof notes, gap: number, jitter: number) => {
    const out: { id: string; x: number; y: number }[] = [];
    let x = margin, y = top, row = 0;
    list.forEach((n, i) => {
      if (x > margin && x + n.width > boardW - margin) { x = margin; y += row + gap; row = 0; }
      const j = jitter ? ((i * 37) % 7 - 3) * jitter : 0;
      out.push({ id: n.id, x: Math.max(0, x + j) / boardW, y: Math.max(0, y + Math.abs(j)) });
      x += n.width + gap; row = Math.max(row, n.height);
    });
    return out;
  };
  if (how === 'grid') return place(ordered, 20, 0);
  if (how === 'spread') return place(ordered, 64, 5);
  if (how === 'stack') return ordered.map((n, i) => ({ id: n.id, x: (margin + (i % 12) * 34) / boardW, y: top + i * 44 }));
  // By colour: a column per colour, in the colours' own order.
  // Columns that no longer fit start a new row of columns below the tallest so far.
  const out: { id: string; x: number; y: number }[] = [];
  let x = margin, rowTop = top, bottom = top;
  for (const c of NOTE_COLORS) {
    const col = ordered.filter(n => n.color === c);
    if (!col.length) continue;
    const w = Math.max(...col.map(n => n.width));
    if (x > margin && x + w > boardW - margin) { x = margin; rowTop = bottom + 40; }
    let y = rowTop;
    for (const n of col) { out.push({ id: n.id, x: x / boardW, y }); y += n.height + 18; }
    bottom = Math.max(bottom, y);
    x += w + 28;
  }
  return out;
}

/** A status board's short key, from its name's initials ("Kế hoạch tuần" → "KHT"): card ids read "KHT-12". */
export function boardKey(name: string): string {
  const words = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D')
    .toUpperCase().split(/[^A-Z0-9]+/).filter(Boolean);
  const key = words.length > 1 ? words.map(w => w[0]).join('').slice(0, 4) : (words[0] ?? '').slice(0, 3);
  return key || 'THE';
}
export const cardRef = (boardName: string, n: number | null | undefined) => (n ? `${boardKey(boardName)}-${n}` : '');

/** A page of a free board: the first is the board's own path (id ""), the others "<board's path>/p/<id>". */
export type BoardPage = { id: string; name: string; path: string };
export const PAGE_LIMITS = { perBoard: 30, name: 40 } as const;
export const pagePath = (boardPath: string, id: string) => (id ? `${boardPath}/p/${id}` : boardPath);
/** The board path and page id a board's page path is made of (a free board's or a status board's), or null when it is not one. */
export function splitPagePath(path: string): { board: string; page: string } | null {
  const m = /^(\/notes\/board(?:\/[a-z0-9]{10,40})?|\/notes\/lanes\/[a-z0-9]{10,40})(?:\/p\/([a-z0-9]{10,40}))?$/.exec(path);
  return m ? { board: m[1], page: m[2] ?? '' } : null;
}


/** The cookie Sổ note keeps its sidebar's state in ("folded" or "open"), so the server draws it so. */
export const NOTES_SIDEBAR_COOKIE = 'lenote-notes-sidebar';

/** The #tags in a note's text: letters, digits, _ and -, kept in lower case, each once. */
export function tagsOf(text: string): string[] {
  const out = new Set<string>();
  for (const m of text.matchAll(/(?:^|[\s(])#([\p{L}\p{N}_-]{1,32})/gu)) out.add(m[1].toLowerCase());
  return [...out];
}

/** Notes written on their own ("Note mới") one member may keep, and that may be brought in from a browser at once. */
export const LOOSE_LIMIT = 2000;

/** A note written on its own, as kept: in the account (path empty) or in a guest's browser. */
export type LooseNote = {
  id: string; content: string; color: string; pinned: boolean; createdAt: string; updatedAt: string;
  /** Where it sits on an anonymous visitor's board (`x` a fraction of its width, `y` pixels): none until it is moved. */
  x?: number; y?: number;
  /** Its deadline, "YYYY-MM-DD", or none. */
  due?: string | null;
  /** How the sheet looks, as far as it differs from the usual (see readLook); none: the usual. */
  look?: Partial<NoteLook> | null;
  /** On the board: folded, its size and its text size, as a member's notes have them (none: the usual). */
  collapsed?: boolean; width?: number; height?: number | null; textSize?: string;
};

/** Where such a note is written, and opened again. */
export const looseHref = (id?: string) => (id ? `/notes/new?id=${encodeURIComponent(id)}` : '/notes/new');

/** A note written on its own, as the notebook lists it (the shape is NotebookItem's, in server.ts). */
export function looseItem(n: LooseNote) {
  return {
    id: n.id, kind: 'note' as const, text: n.content, quote: '', color: n.color, loose: true,
    source: { title: 'Viết ở Sổ note', href: looseHref() }, href: looseHref(n.id),
    pinned: n.pinned, tags: tagsOf(plainText(n.content)), createdAt: n.createdAt, updatedAt: n.updatedAt, due: n.due ?? null,
    ...(n.look && { look: readLook(n.look) }),
  };
}

/* ── The look of one sheet: how it is held up and where, its tilt, corner, shadow and lines ─────────────────── */

export const ATTACHES = [
  { key: 'tape', name: 'Băng dính', emoji: '🩹' },
  { key: 'pin', name: 'Đinh ghim', emoji: '📍' },
  { key: 'clip', name: 'Kẹp giấy', emoji: '📎' },
  { key: 'none', name: 'Không gắn', emoji: '∅' },
] as const;
/** Where it is held: across a top corner ("tl", "tr") or both ("corners") is for tape alone. */
export const ATTACH_SPOTS = [
  { key: 'center', name: 'Giữa' },
  { key: 'left', name: 'Trái' },
  { key: 'right', name: 'Phải' },
  { key: 'tl', name: 'Chéo góc trái' },
  { key: 'tr', name: 'Chéo góc phải' },
  { key: 'corners', name: 'Chéo 2 góc' },
] as const;
/** The spots across a corner: tape only. */
export const isCornerSpot = (at: string) => at === 'tl' || at === 'tr' || at === 'corners';
export const TILTS = [
  { key: 'none', name: 'Thẳng' },
  { key: 'soft', name: 'Hơi nghiêng' },
  { key: 'more', name: 'Nghiêng nhiều' },
] as const;
export const SHADOWS = [
  { key: 'flat', name: 'Không' },
  { key: 'soft', name: 'Nhẹ' },
  { key: 'deep', name: 'Đậm' },
] as const;
export const LINES = [
  { key: 'plain', name: 'Trơn' },
  { key: 'ruled', name: 'Kẻ ngang' },
  { key: 'grid', name: 'Ô ly' },
  { key: 'dots', name: 'Chấm bi' },
] as const;

export type NoteLook = {
  attach: (typeof ATTACHES)[number]['key'];
  at: (typeof ATTACH_SPOTS)[number]['key'];
  tilt: (typeof TILTS)[number]['key'];
  fold: boolean;
  shadow: (typeof SHADOWS)[number]['key'];
  lines: (typeof LINES)[number]['key'];
};

/** The usual look: tape in the middle, a slight tilt, the corner folded, a soft shadow, ruled lines. */
export const DEFAULT_LOOK: NoteLook = { attach: 'tape', at: 'center', tilt: 'soft', fold: true, shadow: 'soft', lines: 'ruled' };

const pick = <T extends readonly { key: string }[]>(list: T, v: unknown, d: T[number]['key']): T[number]['key'] =>
  list.some(x => x.key === v) ? v as T[number]['key'] : d;

/** A look as kept (any JSON, or none), each part checked and the rest the usual. */
export function readLook(v: unknown): NoteLook {
  const o = v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {};
  const attach = pick(ATTACHES, o.attach, DEFAULT_LOOK.attach);
  const at = pick(ATTACH_SPOTS, o.at, DEFAULT_LOOK.at);
  return {
    attach,
    // Across a corner is for tape; a pin or a clip held so goes back to the middle.
    at: isCornerSpot(at) && attach !== 'tape' ? 'center' : at,
    tilt: pick(TILTS, o.tilt, DEFAULT_LOOK.tilt),
    fold: typeof o.fold === 'boolean' ? o.fold : DEFAULT_LOOK.fold,
    shadow: pick(SHADOWS, o.shadow, DEFAULT_LOOK.shadow),
    lines: pick(LINES, o.lines, DEFAULT_LOOK.lines),
  };
}

/** Only what differs from the usual, so a note left as it was keeps nothing. */
export function lookToKeep(look: NoteLook): Partial<NoteLook> | null {
  const out: Partial<NoteLook> = {};
  for (const k of Object.keys(DEFAULT_LOOK) as (keyof NoteLook)[]) if (look[k] !== DEFAULT_LOOK[k]) (out as Record<string, unknown>)[k] = look[k];
  return Object.keys(out).length ? out : null;
}

/** How far a sheet leans, in degrees: its own slant (tiltOf), none, or twice as much and never barely. */
export function lookTilt(look: NoteLook, id: string, max = 2.2): number {
  if (look.tilt === 'none') return 0;
  const t = tiltOf(id, max);
  if (look.tilt === 'soft') return t;
  return (t < 0 ? -1 : 1) * Math.max(Math.abs(t) * 2.2, max * 1.2);
}

/** The lines on a sheet, drawn behind its text (`line` the text's line height). */
export function linesStyle(lines: NoteLook['lines'], line: number): { backgroundImage?: string; backgroundSize?: string } {
  const ink = 'rgb(0 0 0 / .07)';
  if (lines === 'ruled') return { backgroundImage: `repeating-linear-gradient(to bottom, transparent 0 ${line - 1}px, ${ink} ${line - 1}px ${line}px)` };
  if (lines === 'grid') {
    const g = Math.round(line / 2);
    return { backgroundImage: `linear-gradient(${ink} 1px, transparent 1px), linear-gradient(90deg, ${ink} 1px, transparent 1px)`, backgroundSize: `${g}px ${g}px` };
  }
  if (lines === 'dots') {
    const g = Math.round(line / 2);
    return { backgroundImage: 'radial-gradient(rgb(0 0 0 / .16) 1px, transparent 1.3px)', backgroundSize: `${g}px ${g}px` };
  }
  return {};
}

/** The classes a sheet's look puts on it: its corner and its shadow. */
export const lookClass = (look: NoteLook) => `${look.fold ? '' : 'note-nofold'} note-shadow-${look.shadow}`;

/* ── A thread between two notes on a board: its line, colour, dashes, arrows, and where it is tied on each ────── */

export const THREAD_KINDS = [
  { key: 'curve', name: 'Cong' },
  { key: 'straight', name: 'Thẳng' },
  { key: 'elbow', name: 'Gấp khúc' },
] as const;
export const THREAD_COLORS = [
  { key: 'red', name: 'Chỉ đỏ', hex: '#d6336c' },
  { key: 'ink', name: 'Mực đen', hex: '#343a40' },
  { key: 'blue', name: 'Xanh dương', hex: '#1c7ed6' },
  { key: 'green', name: 'Xanh lá', hex: '#2f9e44' },
  { key: 'amber', name: 'Vàng cam', hex: '#f08c00' },
] as const;
/** What a thread ends in, at either end. */
export const THREAD_HEADS = [
  { key: 'none', name: 'Không' },
  { key: 'triangle', name: 'Mũi tên' },
  { key: 'open', name: 'Mũi tên rỗng' },
  { key: 'dot', name: 'Chấm tròn' },
  { key: 'diamond', name: 'Hình thoi' },
  { key: 'bar', name: 'Gạch ngang' },
] as const;
export const THREAD_LINES = [
  { key: 'solid', name: 'Liền' },
  { key: 'dash', name: 'Đứt' },
  { key: 'dot', name: 'Chấm' },
] as const;
export const THREAD_WIDTHS = [
  { key: 'thin', name: 'Mảnh', px: 1.6 },
  { key: 'normal', name: 'Vừa', px: 2.4 },
  { key: 'thick', name: 'Dày', px: 3.8 },
] as const;
/** Where a thread is tied on a note: its pin, the middle of a side, or the side facing the other note. */
export const THREAD_ENDS = [
  { key: 'auto', name: 'Tự động' },
  { key: 'pin', name: 'Ghim' },
  { key: 'top', name: 'Trên' },
  { key: 'right', name: 'Phải' },
  { key: 'bottom', name: 'Dưới' },
  { key: 'left', name: 'Trái' },
  // A quarter of the way along a side, from its start (top-1: near the left of the top side) and from its end.
  { key: 'top-1', name: 'Trên, bên trái' },
  { key: 'top-3', name: 'Trên, bên phải' },
  { key: 'right-1', name: 'Phải, phía trên' },
  { key: 'right-3', name: 'Phải, phía dưới' },
  { key: 'bottom-1', name: 'Dưới, bên trái' },
  { key: 'bottom-3', name: 'Dưới, bên phải' },
  { key: 'left-1', name: 'Trái, phía trên' },
  { key: 'left-3', name: 'Trái, phía dưới' },
] as const;
export type ThreadEnd = (typeof THREAD_ENDS)[number]['key'];
export type ThreadHead = (typeof THREAD_HEADS)[number]['key'];
export type ThreadStyle = {
  kind: (typeof THREAD_KINDS)[number]['key'];
  color: (typeof THREAD_COLORS)[number]['key'];
  line: (typeof THREAD_LINES)[number]['key'];
  width: (typeof THREAD_WIDTHS)[number]['key'];
  /** What it ends in at the first note, and at the second. */
  start: ThreadHead; end: ThreadHead;
  from: ThreadEnd; to: ThreadEnd;
  /**
   * How far it was dragged off its usual path, in pixels: for a curve, its middle away from the straight line between
   * its ends (to the left of the way it goes, minus to the right); for an elbow, its middle stretch off the halfway
   * line. None: as it hangs by itself.
   */
  bend: number | null;
  /**
   * The points it is drawn through between its ends (a curve smoothly, a straight thread from one to the next), each
   * kept as how far along the line between its ends it is (0 to 1) and how far off it, in pixels: they follow the notes.
   */
  points: [number, number][];
};
/** The most points a thread is drawn through. */
export const THREAD_POINTS_MAX = 8;
/** Tied by default to the sides facing each other, found again as the notes move. */
export const DEFAULT_THREAD: ThreadStyle = { kind: 'curve', color: 'red', line: 'solid', width: 'normal', start: 'none', end: 'none', from: 'auto', to: 'auto', bend: null, points: [] };

/**
 * A thread's style as kept (a JSON column, or what a page sent): each part checked, the usual where it is not good.
 * Threads kept before had `dash` (true or false) and `arrow` ("end" or "both"): read as the line and the heads.
 */
export function readThreadStyle(v: unknown): ThreadStyle {
  const o = v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {};
  const one = <T extends readonly { key: string }[]>(list: T, x: unknown, d: T[number]['key']) => (list.some(i => i.key === x) ? x as T[number]['key'] : d);
  const was = o.arrow === 'end' || o.arrow === 'both' ? o.arrow : null;
  return {
    kind: one(THREAD_KINDS, o.kind, DEFAULT_THREAD.kind),
    color: one(THREAD_COLORS, o.color, DEFAULT_THREAD.color),
    line: one(THREAD_LINES, o.line, o.dash === true ? 'dash' : DEFAULT_THREAD.line),
    width: one(THREAD_WIDTHS, o.width, DEFAULT_THREAD.width),
    start: one(THREAD_HEADS, o.start, was === 'both' ? 'triangle' : DEFAULT_THREAD.start),
    end: one(THREAD_HEADS, o.end, was ? 'triangle' : DEFAULT_THREAD.end),
    from: one(THREAD_ENDS, o.from, DEFAULT_THREAD.from),
    to: one(THREAD_ENDS, o.to, DEFAULT_THREAD.to),
    bend: typeof o.bend === 'number' && Number.isFinite(o.bend) ? Math.round(Math.max(-3000, Math.min(3000, o.bend))) : null,
    points: Array.isArray(o.points)
      ? o.points.filter((x): x is [number, number] => Array.isArray(x) && x.length === 2 && x.every(v => typeof v === 'number' && Number.isFinite(v)))
        .slice(0, THREAD_POINTS_MAX).map(([t, d]) => [Math.round(Math.max(-1, Math.min(2, t)) * 1e4) / 1e4, Math.round(Math.max(-3000, Math.min(3000, d)))])
      : [],
  };
}
/** What of a thread's style differs from the usual: what is kept; none when it is the usual. */
export function threadStyleToKeep(s: ThreadStyle): Partial<ThreadStyle> | null {
  const out: Partial<ThreadStyle> = {};
  for (const k of Object.keys(DEFAULT_THREAD) as (keyof ThreadStyle)[]) if (JSON.stringify(s[k]) !== JSON.stringify(DEFAULT_THREAD[k])) (out as Record<string, unknown>)[k] = s[k];
  return Object.keys(out).length ? out : null;
}
export const threadHex = (s: ThreadStyle) => THREAD_COLORS.find(c => c.key === s.color)?.hex ?? '#d6336c';
export const threadPx = (s: ThreadStyle) => THREAD_WIDTHS.find(w => w.key === s.width)?.px ?? 2.4;
/** The dashes of a thread's line, for its width. */
export const threadDash = (s: ThreadStyle) => (s.line === 'dash' ? `${threadPx(s) * 3.4} ${threadPx(s) * 2.6}` : s.line === 'dot' ? `0.1 ${threadPx(s) * 2.6}` : undefined);
