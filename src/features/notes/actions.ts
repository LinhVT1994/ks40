'use server';

/*
 * Sticky notes: a member sticks a coloured note on any page of the site, where it stays for them on each visit.
 * Private: only its owner ever reads or changes it. They are Note rows with a `path`.
 */
import { auth } from '@/auth';
import { db } from '@/lib/db';
import { BOARD_EMOJIS, BOARD_TEMPLATES, LANE_EMOJIS, LANE_LIMITS, NOTE_COLORS, PAGE_NOTE_LIMITS as L, lanesPath, readLanes, LANE_WIDTHS, type BoardTemplate, type LaneWidth, type Lane, type LaneCard, type PageNote, type PageNoteColor } from './lib';

const SELECT = { id: true, content: true, color: true, x: true, y: true, collapsed: true } as const;

async function me(): Promise<string | null> {
  const session = await auth();
  return session?.user?.id ?? null;
}

/** The page a note goes on: a site path, without query or hash. Null when it is not one. */
function cleanPath(path: unknown): string | null {
  if (typeof path !== 'string') return null;
  const p = path.split(/[?#]/)[0];
  if (!p.startsWith('/') || p.startsWith('//') || p.length > L.path) return null;
  return p.length > 1 ? p.replace(/\/+$/, '') : p;
}

const toNote = (n: { id: string; content: string; color: string; x: number | null; y: number | null; collapsed: boolean }): PageNote => ({
  id: n.id, content: n.content, color: (NOTE_COLORS as readonly string[]).includes(n.color) ? (n.color as PageNoteColor) : 'yellow',
  x: n.x ?? 0.5, y: n.y ?? 120, collapsed: n.collapsed,
});

/** The member's notes on a page; none for a visitor. */
export async function getPageNotesAction(path: string): Promise<PageNote[]> {
  const userId = await me();
  const p = cleanPath(path);
  if (!userId || !p) return [];
  const notes = await db.note.findMany({ where: { userId, path: p }, orderBy: { createdAt: 'asc' }, select: SELECT, take: L.perPage });
  return notes.map(toNote);
}

type Result<T> = { ok: true; note: T } | { ok: false; error: string };

export async function createPageNoteAction(input: { path: string; x: number; y: number; color?: string }): Promise<Result<PageNote>> {
  const userId = await me();
  if (!userId) return { ok: false, error: 'Đăng nhập để dán note.' };
  const p = cleanPath(input?.path);
  if (!p) return { ok: false, error: 'Không dán note được ở trang này.' };
  if (await db.note.count({ where: { userId, path: p } }) >= L.perPage) return { ok: false, error: `Mỗi trang dán tối đa ${L.perPage} note.` };
  const note = await db.note.create({
    data: {
      userId, path: p, content: '',
      color: (NOTE_COLORS as readonly string[]).includes(input.color ?? '') ? input.color! : 'yellow',
      x: clampX(input.x), y: clampY(input.y),
    },
    select: SELECT,
  });
  return { ok: true, note: toNote(note) };
}

const clampX = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0.5);
const clampY = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(L.maxY, Math.max(0, Math.round(v))) : 120);

/** Changes one of the member's own notes: its text, colour, place or fold. */
export async function updatePageNoteAction(id: string, patch: { content?: string; color?: string; x?: number; y?: number; collapsed?: boolean }): Promise<Result<true>> {
  const userId = await me();
  if (!userId || typeof id !== 'string') return { ok: false, error: 'Không lưu được note.' };
  const data: { content?: string; color?: string; x?: number; y?: number; collapsed?: boolean } = {};
  if (patch.content !== undefined) {
    if (typeof patch.content !== 'string') return { ok: false, error: 'Nội dung không hợp lệ.' };
    if (patch.content.length > L.content) return { ok: false, error: `Note dài tối đa ${L.content} ký tự.` };
    data.content = patch.content;
  }
  if (patch.color !== undefined) {
    if (!(NOTE_COLORS as readonly string[]).includes(patch.color)) return { ok: false, error: 'Màu không hợp lệ.' };
    data.color = patch.color;
  }
  if (patch.x !== undefined) data.x = clampX(patch.x);
  if (patch.y !== undefined) data.y = clampY(patch.y);
  if (patch.collapsed !== undefined) data.collapsed = !!patch.collapsed;
  const { count } = await db.note.updateMany({ where: { id, userId, path: { not: null } }, data });
  return count ? { ok: true, note: true } : { ok: false, error: 'Không tìm thấy note.' };
}

export async function deletePageNoteAction(id: string): Promise<Result<true>> {
  const userId = await me();
  if (!userId || typeof id !== 'string') return { ok: false, error: 'Không xoá được note.' };
  const { count } = await db.note.deleteMany({ where: { id, userId, path: { not: null } } });
  return count ? { ok: true, note: true } : { ok: false, error: 'Không tìm thấy note.' };
}

/* ── Sổ note: pins, boards, notes copied onto a board, threads between notes ─────────────────────────────── */

const BOARD_ROOT = '/notes/board';

/** Keeps one of the member's notes, highlights or sticky notes at the top of the notebook, or lets it go. */
export async function setPinnedAction(kind: 'note' | 'highlight' | 'sticky', id: string, pinned: boolean): Promise<Result<true>> {
  const userId = await me();
  if (!userId || typeof id !== 'string') return { ok: false, error: 'Không ghim được.' };
  // A pin is not an edit: the note keeps its place among the newest, so its updatedAt is written back as it was.
  if (kind === 'sticky') {
    const n = await db.note.findFirst({ where: { id, userId, path: { not: null } }, select: { updatedAt: true } });
    if (!n) return { ok: false, error: 'Không tìm thấy note.' };
    await db.note.update({ where: { id }, data: { pinned: !!pinned, updatedAt: n.updatedAt } });
  } else {
    const a = await db.articleAnnotation.findFirst({ where: { id, userId }, select: { updatedAt: true } });
    if (!a) return { ok: false, error: 'Không tìm thấy note.' };
    await db.articleAnnotation.update({ where: { id }, data: { pinned: !!pinned, updatedAt: a.updatedAt } });
  }
  return { ok: true, note: true };
}

const boardName = (v: unknown) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, 40) : '');

/** A new board of the member's own: free, or a status board with the lanes of a template. */
export async function createBoardAction(name: string, template: BoardTemplate = 'free'): Promise<Result<{ id: string; path: string }>> {
  const userId = await me();
  if (!userId) return { ok: false, error: 'Đăng nhập để tạo bảng.' };
  const n = boardName(name);
  if (!n) return { ok: false, error: 'Đặt tên cho bảng nhé.' };
  const t = BOARD_TEMPLATES.find(x => x.key === template) ?? BOARD_TEMPLATES[0];
  if (await db.noteBoard.count({ where: { userId } }) >= 20) return { ok: false, error: 'Tối đa 20 bảng.' };
  const b = await db.noteBoard.create({
    data: { userId, name: n, emoji: t.lanes ? t.emoji : '📌', ...(t.lanes && { kind: 'lanes', lanes: t.lanes.map(l => ({ ...l })) }) },
    select: { id: true },
  });
  return { ok: true, note: { id: b.id, path: `${BOARD_ROOT}/${b.id}` } };
}

export async function renameBoardAction(id: string, name: string, emoji?: string): Promise<Result<true>> {
  const userId = await me();
  const n = boardName(name);
  if (!userId || typeof id !== 'string' || !n) return { ok: false, error: 'Không đổi tên được.' };
  const { count } = await db.noteBoard.updateMany({
    where: { id, userId }, data: { name: n, ...(BOARD_EMOJIS.includes(emoji ?? '') && { emoji }) },
  });
  return count ? { ok: true, note: true } : { ok: false, error: 'Không tìm thấy bảng.' };
}

/** Throws a board away, with the notes on it. */
export async function deleteBoardAction(id: string): Promise<Result<true>> {
  const userId = await me();
  if (!userId || typeof id !== 'string') return { ok: false, error: 'Không xoá được bảng.' };
  const board = await db.noteBoard.findFirst({ where: { id, userId }, select: { id: true } });
  if (!board) return { ok: false, error: 'Không tìm thấy bảng.' };
  await db.$transaction([
    db.note.deleteMany({ where: { userId, path: { in: [`${BOARD_ROOT}/${id}`, lanesPath(id)] } } }),
    db.noteBoard.delete({ where: { id } }),
  ]);
  return { ok: true, note: true };
}

/** One of the member's boards, from the path it is seen on; the first board is "/notes/board". */
async function ownBoard(userId: string, path: string): Promise<{ id: string; kind: string; lanes: Lane[] } | null> {
  if (path === BOARD_ROOT) return { id: '', kind: 'free', lanes: [] };
  const id = path.startsWith(`${BOARD_ROOT}/`) ? path.slice(BOARD_ROOT.length + 1) : '';
  const b = id ? await db.noteBoard.findFirst({ where: { id, userId }, select: { id: true, kind: true, lanes: true } }) : null;
  return b && { id: b.id, kind: b.kind, lanes: readLanes(b.lanes) };
}

/** The order after the last card of a lane. */
async function nextOrder(userId: string, path: string, lane: string): Promise<number> {
  const last = await db.note.findFirst({ where: { userId, path, lane }, orderBy: { y: 'desc' }, select: { y: true } });
  return (last?.y ?? 0) + 1;
}

/**
 * Sticks a copy of something in the notebook on a board: what was written, the passage it is about, and where it
 * came from. The note in the article stays where it is.
 */
export async function copyToBoardAction(input: { text: string; quote?: string; source?: string; color?: string; board: string }): Promise<Result<{ path: string }>> {
  const userId = await me();
  if (!userId) return { ok: false, error: 'Đăng nhập để dán note.' };
  const p = cleanPath(input?.board);
  const board = p ? await ownBoard(userId, p) : null;
  if (!p || !board) return { ok: false, error: 'Không tìm thấy bảng.' };
  // A status board takes it as a card at the end of its first lane.
  const lanes = board.kind === 'lanes';
  const at = lanes ? lanesPath(board.id) : p;
  const count = await db.note.count({ where: { userId, path: at } });
  if (count >= (lanes ? CARDS_PER_BOARD : L.perPage)) return { ok: false, error: `Bảng này đã đầy.` };
  const parts = [
    input.quote ? `“${String(input.quote).slice(0, 300)}”` : '',
    typeof input.text === 'string' ? input.text.trim() : '',
    input.source ? `↳ ${String(input.source).slice(0, 120)}` : '',
  ].filter(Boolean);
  const content = parts.join('\n\n').slice(0, L.content);
  // Laid in rows across the top of the board, so copies don't pile up on each other.
  const k = count % 12;
  const color = (NOTE_COLORS as readonly string[]).includes(input.color ?? '') ? input.color! : 'yellow';
  if (lanes) {
    const lane = board.lanes[0]?.id ?? 'todo';
    await db.note.create({ data: { userId, path: at, lane, content, color, y: await nextOrder(userId, at, lane) } });
  } else {
    await db.note.create({ data: { userId, path: p, content, color, x: 0.06 + (k % 4) * 0.22, y: 280 + Math.floor(k / 4) * 260 } });
  }
  return { ok: true, note: { path: p } };
}

export type NoteThread = { id: string; fromId: string; toId: string };

/** The threads between the member's notes on a page. */
export async function getThreadsAction(path: string): Promise<NoteThread[]> {
  const userId = await me();
  const p = cleanPath(path);
  if (!userId || !p) return [];
  return db.noteLink.findMany({ where: { userId, from: { path: p }, to: { path: p } }, select: { id: true, fromId: true, toId: true }, take: 200 });
}

/** Ties a thread between two of the member's notes on one page. */
export async function linkNotesAction(fromId: string, toId: string): Promise<Result<NoteThread>> {
  const userId = await me();
  if (!userId || typeof fromId !== 'string' || typeof toId !== 'string' || fromId === toId) return { ok: false, error: 'Không nối được.' };
  const both = await db.note.findMany({ where: { id: { in: [fromId, toId] }, userId, path: { not: null } }, select: { path: true } });
  if (both.length !== 2 || both[0].path !== both[1].path) return { ok: false, error: 'Chỉ nối được hai note trên cùng một bảng.' };
  // One thread between two notes, whichever way it was drawn.
  const existing = await db.noteLink.findFirst({ where: { userId, OR: [{ fromId, toId }, { fromId: toId, toId: fromId }] }, select: { id: true, fromId: true, toId: true } });
  if (existing) return { ok: true, note: existing };
  const link = await db.noteLink.create({ data: { userId, fromId, toId }, select: { id: true, fromId: true, toId: true } });
  return { ok: true, note: link };
}

export async function unlinkNotesAction(id: string): Promise<Result<true>> {
  const userId = await me();
  if (!userId || typeof id !== 'string') return { ok: false, error: 'Không gỡ được.' };
  const { count } = await db.noteLink.deleteMany({ where: { id, userId } });
  return count ? { ok: true, note: true } : { ok: false, error: 'Không tìm thấy sợi chỉ.' };
}

/* ── Status boards ───────────────────────────────────────────────────────────────────────────────────── */

const CARDS_PER_BOARD = 300;

/** One of the member's status boards, by id. */
async function lanesBoard(userId: string, id: unknown) {
  if (typeof id !== 'string' || !id) return null;
  const b = await db.noteBoard.findFirst({ where: { id, userId, kind: 'lanes' }, select: { id: true, lanes: true } });
  return b && { id: b.id, lanes: readLanes(b.lanes), path: lanesPath(b.id) };
}

/**
 * The lanes of a status board, as the member left them: renamed, added, reordered or taken away. A lane taken away
 * hands its cards to the first lane left.
 */
export async function setLanesAction(boardId: string, input: Lane[]): Promise<Result<Lane[]>> {
  const userId = await me();
  const board = userId ? await lanesBoard(userId, boardId) : null;
  if (!userId || !board) return { ok: false, error: 'Không tìm thấy bảng.' };
  const seen = new Set<string>();
  const lanes = (Array.isArray(input) ? input : []).flatMap(l => {
    const id = typeof l?.id === 'string' && /^[\w-]{1,40}$/.test(l.id) ? l.id : '';
    const name = typeof l?.name === 'string' ? l.name.replace(/\s+/g, ' ').trim().slice(0, LANE_LIMITS.name) : '';
    if (!id || !name || seen.has(id)) return [];
    seen.add(id);
    return [{ id, name, emoji: LANE_EMOJIS.includes(l.emoji) ? l.emoji : '📝' }];
  });
  if (!lanes.length) return { ok: false, error: 'Bảng cần ít nhất một cột.' };
  if (lanes.length > LANE_LIMITS.lanes) return { ok: false, error: `Tối đa ${LANE_LIMITS.lanes} cột.` };
  const gone = board.lanes.map(l => l.id).filter(id => !seen.has(id));
  await db.$transaction([
    db.noteBoard.update({ where: { id: board.id }, data: { lanes } }),
    ...(gone.length ? [db.note.updateMany({ where: { userId, path: board.path, lane: { in: gone } }, data: { lane: lanes[0].id } })] : []),
  ]);
  return { ok: true, note: lanes };
}

/** A new card at the end of a lane. */
export async function createLaneCardAction(boardId: string, lane: string, color?: string): Promise<Result<LaneCard>> {
  const userId = await me();
  const board = userId ? await lanesBoard(userId, boardId) : null;
  if (!userId || !board) return { ok: false, error: 'Không tìm thấy bảng.' };
  if (!board.lanes.some(l => l.id === lane)) return { ok: false, error: 'Không tìm thấy cột.' };
  if (await db.note.count({ where: { userId, path: board.path } }) >= CARDS_PER_BOARD) return { ok: false, error: `Mỗi bảng tối đa ${CARDS_PER_BOARD} thẻ.` };
  const c = (NOTE_COLORS as readonly string[]).includes(color ?? '') ? color as PageNoteColor : 'yellow';
  const order = await nextOrder(userId, board.path, lane);
  const n = await db.note.create({ data: { userId, path: board.path, lane, content: '', color: c, y: order }, select: { id: true } });
  return { ok: true, note: { id: n.id, lane, content: '', color: c, order } };
}

/** Moves a card to a lane, at an order the page worked out (halfway between the cards it was dropped between). */
export async function moveLaneCardAction(id: string, lane: string, order: number): Promise<Result<true>> {
  const userId = await me();
  if (!userId || typeof id !== 'string' || typeof lane !== 'string' || typeof order !== 'number' || !Number.isFinite(order)) {
    return { ok: false, error: 'Không chuyển được thẻ.' };
  }
  const card = await db.note.findFirst({ where: { id, userId, path: { startsWith: '/notes/lanes/' } }, select: { path: true } });
  const board = card ? await lanesBoard(userId, card.path!.slice('/notes/lanes/'.length)) : null;
  if (!card || !board || !board.lanes.some(l => l.id === lane)) return { ok: false, error: 'Không tìm thấy thẻ.' };
  await db.note.update({ where: { id }, data: { lane, y: order } });
  return { ok: true, note: true };
}

/** How wide a status board's lanes are. */
export async function setLaneWidthAction(boardId: string, width: LaneWidth): Promise<Result<true>> {
  const userId = await me();
  if (!userId || typeof boardId !== 'string' || !LANE_WIDTHS.some(w => w.key === width)) return { ok: false, error: 'Không đổi được.' };
  const { count } = await db.noteBoard.updateMany({ where: { id: boardId, userId, kind: 'lanes' }, data: { laneWidth: width } });
  return count ? { ok: true, note: true } : { ok: false, error: 'Không tìm thấy bảng.' };
}
