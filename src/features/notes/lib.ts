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
export type PageNote = { id: string; content: string; color: PageNoteColor; x: number; y: number; collapsed: boolean };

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
  (s ?? '').replace(/<[^>]+>/g, ' ')
    // Markdown marks, but not a #tag or a word_with_underscores: headings lose their #s, emphasis its _s.
    .replace(/^\s{0,3}#{1,6}\s+/gm, '').replace(/(^|[^\p{L}\p{N}])_{1,2}([^_\n]+)_{1,2}(?![\p{L}\p{N}])/gu, '$1$2').replace(/[*`>~]+/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\s+/g, ' ').trim();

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
export type LaneCard = { id: string; lane: string; content: string; color: PageNoteColor; order: number };

/** The kinds of board, and the lanes a new status board starts with. */
export const BOARD_TEMPLATES = [
  { key: 'free', name: 'Bảng tự do', emoji: '🧷', hint: 'Dán note đâu cũng được', lanes: null },
  { key: 'status', name: 'Theo trạng thái', emoji: '🗂️', hint: 'Cần làm · Đang làm · Xong', lanes: [
    { id: 'todo', name: 'Cần làm', emoji: '📝' }, { id: 'doing', name: 'Đang làm', emoji: '⏳' }, { id: 'done', name: 'Xong', emoji: '✅' }] },
  { key: 'writing', name: 'Viết bài', emoji: '✍️', hint: 'Ý tưởng · Nháp · Chờ duyệt · Đã đăng', lanes: [
    { id: 'idea', name: 'Ý tưởng', emoji: '💡' }, { id: 'draft', name: 'Nháp', emoji: '📝' }, { id: 'review', name: 'Chờ duyệt', emoji: '👀' }, { id: 'live', name: 'Đã đăng', emoji: '🚀' }] },
  { key: 'reading', name: 'Đọc sách', emoji: '📚', hint: 'Muốn đọc · Đang đọc · Đã đọc', lanes: [
    { id: 'want', name: 'Muốn đọc', emoji: '🔖' }, { id: 'reading', name: 'Đang đọc', emoji: '📖' }, { id: 'read', name: 'Đã đọc', emoji: '🎉' }] },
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
