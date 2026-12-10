'use server';

/*
 * Sticky notes: a member sticks a coloured note on any page of the site, where it stays for them on each visit.
 * Private: only its owner ever reads or changes it. They are Note rows with a `path`.
 */
import { auth } from '@/auth';
import { db } from '@/lib/db';
import { Prisma } from '@prisma/client';
import { cleanRich } from './rich';
import { calendarPath, CALENDAR_LIMITS, isDay, todayIn, type CalendarNote, BOARD_TEMPLATES, LANE_LIMITS, NOTE_COLORS, PAGE_NOTE_LIMITS as L, lanesPath, readLanes, LANE_WIDTHS, type BoardTemplate, type LaneWidth, type Lane, type LaneCard, type PageNote, type PageNoteColor, readNoteHeight, readNoteWidth, readTextSize, readBoardSettings, type BoardSettings, PAGE_LIMITS, pagePath, splitPagePath, type BoardPage, LOOSE_LIMIT, type LooseNote, lookToKeep, readLook, readDue, type NoteLook, readThreadStyle, threadStyleToKeep, type ThreadEnd, type ThreadStyle } from './lib';
import { isNoteIcon } from './icons';
import { isPhoto, keptX, readDrawing, type Mark } from './drawing';
import { isStoredImageUrl } from '@/lib/image-store';
import { mayStickOn } from './premium/plan';

const SELECT = { id: true, content: true, color: true, x: true, y: true, collapsed: true, width: true, height: true, textSize: true, look: true, due: true } as const;

async function me(): Promise<string | null> {
  const session = await auth();
  return session?.user?.id ?? null;
}

/** The member, and whether they have Sổ note Premium (the session reads it fresh from the database). */
async function who(): Promise<{ id: string; premium: boolean } | null> {
  const session = await auth();
  const id = session?.user?.id;
  return id ? { id, premium: session?.user?.notesPremium === true } : null;
}

/** Free keeps the first board; the rest is Sổ note Premium's (premium/plan.ts). */
const PREMIUM_ONLY = 'Đây là tính năng của Sổ note Premium.';
const PREMIUM_ONLY_PAGE = 'Dán note ở đây cần Sổ note Premium. Bản miễn phí dán được trên Bảng note đầu tiên.';

/** The page a note goes on: a site path, without query or hash. Null when it is not one. */
function cleanPath(path: unknown): string | null {
  if (typeof path !== 'string') return null;
  const p = path.split(/[?#]/)[0];
  if (!p.startsWith('/') || p.startsWith('//') || p.length > L.path) return null;
  return p.length > 1 ? p.replace(/\/+$/, '') : p;
}

const toNote = (n: { id: string; content: string; color: string; x: number | null; y: number | null; collapsed: boolean; width: number | null; height: number | null; textSize: string | null; look: unknown; due: string | null }): PageNote => ({
  id: n.id, content: n.content, color: (NOTE_COLORS as readonly string[]).includes(n.color) ? (n.color as PageNoteColor) : 'yellow',
  x: n.x ?? 0.5, y: n.y ?? 120, collapsed: n.collapsed, width: readNoteWidth(n.width), height: readNoteHeight(n.height), textSize: readTextSize(n.textSize), look: readLook(n.look), due: readDue(n.due),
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
  const u = await who();
  if (!u) return { ok: false, error: 'Đăng nhập để dán note.' };
  const userId = u.id;
  const p = cleanPath(input?.path);
  if (!p) return { ok: false, error: 'Không dán note được ở trang này.' };
  if (!mayStickOn(p, u.premium)) return { ok: false, error: PREMIUM_ONLY_PAGE };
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

// A fraction of the page's width, or on a board of its span (which reaches out to its sides: see BOARD_SPAN).
const clampX = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? keptX(v) : 0.5);
const clampY = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(L.maxY, Math.max(0, Math.round(v))) : 120);

/** Changes one of the member's own notes: its text, colour, place or fold. */
export async function updatePageNoteAction(id: string, patch: { content?: string; color?: string; x?: number; y?: number; collapsed?: boolean; width?: number; height?: number | null; textSize?: string; look?: Partial<NoteLook>; due?: string | null }): Promise<Result<true>> {
  const userId = await me();
  if (!userId || typeof id !== 'string') return { ok: false, error: 'Không lưu được note.' };
  const data: { content?: string; color?: string; x?: number; y?: number; collapsed?: boolean; width?: number; height?: number | null; textSize?: string; look?: Prisma.InputJsonValue | typeof Prisma.DbNull; due?: string | null } = {};
  if (patch.content !== undefined) {
    if (typeof patch.content !== 'string') return { ok: false, error: 'Nội dung không hợp lệ.' };
    if (patch.content.length > L.content) return { ok: false, error: `Note dài tối đa ${L.content} ký tự.` };
    data.content = cleanRich(patch.content);
  }
  if (patch.color !== undefined) {
    if (!(NOTE_COLORS as readonly string[]).includes(patch.color)) return { ok: false, error: 'Màu không hợp lệ.' };
    data.color = patch.color;
  }
  if (patch.x !== undefined) data.x = clampX(patch.x);
  if (patch.y !== undefined) data.y = clampY(patch.y);
  if (patch.collapsed !== undefined) data.collapsed = !!patch.collapsed;
  if (patch.width !== undefined) data.width = readNoteWidth(patch.width);
  if (patch.height !== undefined) data.height = readNoteHeight(patch.height);
  if (patch.textSize !== undefined) data.textSize = readTextSize(patch.textSize);
  // Only what differs from the usual look is kept; back to the usual, nothing is.
  if (patch.look !== undefined) data.look = lookToKeep(readLook(patch.look)) ?? Prisma.DbNull;
  if (patch.due !== undefined) data.due = readDue(patch.due);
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
export async function setPinnedAction(kind: 'note' | 'highlight' | 'sticky' | 'loose', id: string, pinned: boolean): Promise<Result<true>> {
  const userId = await me();
  if (!userId || typeof id !== 'string') return { ok: false, error: 'Không ghim được.' };
  // A pin is not an edit: the note keeps its place among the newest, so its updatedAt is written back as it was.
  if (kind === 'sticky' || kind === 'loose') {
    const n = await db.note.findFirst({ where: { id, userId, path: kind === 'loose' ? null : { not: null } }, select: { updatedAt: true } });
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
  const u = await who();
  if (!u) return { ok: false, error: 'Đăng nhập để tạo bảng.' };
  if (!u.premium) return { ok: false, error: 'Tạo thêm bảng là tính năng của Sổ note Premium.' };
  const userId = u.id;
  const n = boardName(name);
  if (!n) return { ok: false, error: 'Đặt tên cho bảng nhé.' };
  const t = BOARD_TEMPLATES.find(x => x.key === template) ?? BOARD_TEMPLATES[0];
  if (await db.noteBoard.count({ where: { userId } }) >= 20) return { ok: false, error: 'Tối đa 20 bảng.' };
  const b = await db.noteBoard.create({
    data: { userId, name: n, emoji: t.lanes || t.key === 'calendar' ? t.emoji : '📌', ...(t.lanes && { kind: 'lanes', lanes: t.lanes.map(l => ({ ...l })) }), ...(t.key === 'calendar' && { kind: 'calendar' }) },
    select: { id: true },
  });
  return { ok: true, note: { id: b.id, path: `${BOARD_ROOT}/${b.id}` } };
}

export async function renameBoardAction(id: string, name: string, emoji?: string): Promise<Result<true>> {
  const userId = await me();
  const n = boardName(name);
  if (!userId || typeof id !== 'string' || !n) return { ok: false, error: 'Không đổi tên được.' };
  const { count } = await db.noteBoard.updateMany({
    where: { id, userId }, data: { name: n, ...(isNoteIcon(emoji) && { emoji }) },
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
    db.note.deleteMany({ where: { userId, OR: [{ path: { in: [`${BOARD_ROOT}/${id}`, lanesPath(id), calendarPath(id)] } }, { path: { startsWith: `${BOARD_ROOT}/${id}/p/` } }, { path: { startsWith: `${lanesPath(id)}/p/` } }] } }),
    db.noteDrawing.deleteMany({ where: { userId, OR: [{ path: `${BOARD_ROOT}/${id}` }, { path: { startsWith: `${BOARD_ROOT}/${id}/p/` } }] } }),
    db.notePage.deleteMany({ where: { userId, board: { in: [`${BOARD_ROOT}/${id}`, lanesPath(id)] } } }),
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
  const u = await who();
  if (!u) return { ok: false, error: 'Đăng nhập để dán note.' };
  const parts = [
    input?.quote ? `“${String(input.quote).slice(0, 300)}”` : '',
    typeof input?.text === 'string' ? input.text.trim() : '',
    input?.source ? `↳ ${String(input.source).slice(0, 120)}` : '',
  ].filter(Boolean);
  return stickOnBoard(u, input?.board, parts.join('\n\n').slice(0, L.content), input?.color);
}

/**
 * A note written afresh (the "Note mới" page): kept in the notebook on its own (no board, any member), or stuck on
 * one of the member's boards as it would be by hand.
 */
export async function createNoteAction(input: { content: string; color?: string; board?: string; due?: string | null; look?: Partial<NoteLook> | null }): Promise<Result<{ path: string | null; id?: string }>> {
  const u = await who();
  if (!u) return { ok: false, error: 'Đăng nhập để lưu note vào tài khoản.' };
  const userId = u.id;
  const content = readContent(input?.content);
  if (typeof content !== 'string') return content;
  const look = keptLook(input.look);
  if (input.board) return stickOnBoard(u, input.board, content, input.color, readDue(input.due), look);
  if (await db.note.count({ where: { userId, path: null } }) >= LOOSE_LIMIT) return { ok: false, error: `Sổ đã có ${LOOSE_LIMIT} note viết tay, xoá bớt rồi viết tiếp nhé.` };
  const n = await db.note.create({ data: { userId, content, color: readColor(input.color), due: readDue(input.due), look }, select: { id: true } });
  return { ok: true, note: { path: null, id: n.id } };
}

/** What a note says, cleaned, or why it cannot be kept. */
function readContent(v: unknown): string | { ok: false; error: string } {
  if (typeof v !== 'string') return { ok: false, error: 'Nội dung không hợp lệ.' };
  if (v.length > L.content) return { ok: false, error: `Note dài tối đa ${L.content} ký tự.` };
  const content = cleanRich(v).trim();
  return content || { ok: false, error: 'Viết gì đó lên note đã.' };
}
/** A look as kept: what differs from the usual, or nothing (the column empty). */
const keptLook = (v: unknown) => (v ? lookToKeep(readLook(v)) ?? Prisma.DbNull : Prisma.DbNull);
const readColor = (v: unknown) => (typeof v === 'string' && (NOTE_COLORS as readonly string[]).includes(v) ? v : 'yellow');

/** A note written on its own, as it is opened again to be changed. */
export async function getLooseNoteAction(id: string): Promise<LooseNote | null> {
  const userId = await me();
  if (!userId || typeof id !== 'string') return null;
  const n = await db.note.findFirst({ where: { id, userId, path: null }, select: { id: true, content: true, color: true, pinned: true, due: true, look: true, createdAt: true, updatedAt: true } });
  return n && { ...n, look: n.look as Partial<NoteLook> | null, createdAt: n.createdAt.toISOString(), updatedAt: n.updatedAt.toISOString() };
}

export async function updateLooseNoteAction(id: string, patch: { content?: string; color?: string; due?: string | null; look?: Partial<NoteLook> | null }): Promise<Result<true>> {
  const userId = await me();
  if (!userId || typeof id !== 'string') return { ok: false, error: 'Không lưu được note.' };
  const data: { content?: string; color?: string; due?: string | null; look?: Prisma.InputJsonValue | typeof Prisma.DbNull } = {};
  if (patch?.content !== undefined) {
    const content = readContent(patch.content);
    if (typeof content !== 'string') return content;
    data.content = content;
  }
  if (patch?.color !== undefined) data.color = readColor(patch.color);
  if (patch?.due !== undefined) data.due = readDue(patch.due);
  if (patch?.look !== undefined) data.look = keptLook(patch.look);
  const { count } = await db.note.updateMany({ where: { id, userId, path: null }, data });
  return count ? { ok: true, note: true } : { ok: false, error: 'Không tìm thấy note.' };
}

export async function deleteLooseNoteAction(id: string): Promise<Result<true>> {
  const userId = await me();
  if (!userId || typeof id !== 'string') return { ok: false, error: 'Không xoá được note.' };
  const { count } = await db.note.deleteMany({ where: { id, userId, path: null } });
  return count ? { ok: true, note: true } : { ok: false, error: 'Không tìm thấy note.' };
}

/**
 * Notes a guest wrote in this browser, brought into the account once they sign in: their text, colour, pin and
 * dates kept. Only as many as the account still has room for; the browser forgets them once they are in.
 */
export async function importLooseNotesAction(notes: Pick<LooseNote, 'content' | 'color' | 'pinned' | 'due' | 'look' | 'createdAt' | 'updatedAt'>[]): Promise<Result<{ count: number }>> {
  const userId = await me();
  if (!userId) return { ok: false, error: 'Đăng nhập để chuyển note vào tài khoản.' };
  if (!Array.isArray(notes)) return { ok: false, error: 'Không đọc được note.' };
  const room = LOOSE_LIMIT - await db.note.count({ where: { userId, path: null } });
  const date = (v: unknown) => { const d = typeof v === 'string' ? new Date(v) : null; return d && !Number.isNaN(d.getTime()) && d.getTime() <= Date.now() ? d : new Date(); };
  const data = notes.slice(0, Math.max(0, room)).flatMap(n => {
    const content = readContent(n?.content);
    return typeof content === 'string'
      ? [{ userId, content, color: readColor(n.color), pinned: !!n.pinned, due: readDue(n.due), look: keptLook(n.look), createdAt: date(n.createdAt), updatedAt: date(n.updatedAt) }]
      : [];
  });
  if (data.length) await db.note.createMany({ data });
  return { ok: true, note: { count: data.length } };
}

/**
 * Puts a note on a board: a free board's in rows across its top (so they don't pile up on each other), a status
 * board's at the end of its first lane, a calendar's on today.
 */
async function stickOnBoard({ id: userId, premium }: { id: string; premium: boolean }, boardPath: unknown, content: string, colour: unknown, due: string | null = null, look: Prisma.InputJsonValue | typeof Prisma.DbNull = Prisma.DbNull): Promise<Result<{ path: string }>> {
  const p = cleanPath(boardPath);
  if (p && !mayStickOn(p, premium)) return { ok: false, error: PREMIUM_ONLY_PAGE };
  const board = p ? await ownBoard(userId, p) : null;
  if (!p || !board) return { ok: false, error: 'Không tìm thấy bảng.' };
  const lanes = board.kind === 'lanes', calendar = board.kind === 'calendar';
  const at = lanes ? lanesPath(board.id) : calendar ? calendarPath(board.id) : p;
  const count = await db.note.count({ where: { userId, path: at } });
  if (count >= (lanes ? CARDS_PER_BOARD : calendar ? CALENDAR_LIMITS.notes : L.perPage)) return { ok: false, error: `Bảng này đã đầy.` };
  const k = count % 12;
  const color = typeof colour === 'string' && (NOTE_COLORS as readonly string[]).includes(colour) ? colour : 'yellow';
  if (calendar) {
    const day = todayIn();
    const last = await db.note.findFirst({ where: { userId, path: at, day }, orderBy: { y: 'desc' }, select: { y: true } });
    await db.note.create({ data: { userId, path: at, day, content, color, due, look, y: (last?.y ?? 0) + 1 } });
  } else if (lanes) {
    const lane = board.lanes[0]?.id ?? 'todo';
    await db.note.create({ data: { userId, path: at, lane, content, color, due, look, y: await nextOrder(userId, at, lane), number: await nextNumber(board.id) } });
  } else {
    await db.note.create({ data: { userId, path: p, content, color, due, look, x: 0.06 + (k % 4) * 0.22, y: 280 + Math.floor(k / 4) * 260 } });
  }
  return { ok: true, note: { path: p } };
}

export type NoteThread = { id: string; fromId: string; toId: string; style: ThreadStyle };
const THREAD = { id: true, fromId: true, toId: true, style: true } as const;
const toThread = (t: { id: string; fromId: string; toId: string; style: unknown }): NoteThread => ({ ...t, style: readThreadStyle(t.style) });

/** The threads between the member's notes on a page. */
export async function getThreadsAction(path: string): Promise<NoteThread[]> {
  const userId = await me();
  const p = cleanPath(path);
  if (!userId || !p) return [];
  return (await db.noteLink.findMany({ where: { userId, from: { path: p }, to: { path: p } }, select: THREAD, take: 200 })).map(toThread);
}

/** Ties a thread between two of the member's notes on one page. */
export async function linkNotesAction(fromId: string, toId: string, style?: Partial<ThreadStyle>): Promise<Result<NoteThread>> {
  const userId = await me();
  if (!userId || typeof fromId !== 'string' || typeof toId !== 'string' || fromId === toId) return { ok: false, error: 'Không nối được.' };
  const both = await db.note.findMany({ where: { id: { in: [fromId, toId] }, userId, path: { not: null } }, select: { path: true } });
  if (both.length !== 2 || both[0].path !== both[1].path) return { ok: false, error: 'Chỉ nối được hai note trên cùng một bảng.' };
  // One thread between two notes, whichever way it was drawn.
  const existing = await db.noteLink.findFirst({ where: { userId, OR: [{ fromId, toId }, { fromId: toId, toId: fromId }] }, select: THREAD });
  if (existing) return { ok: true, note: toThread(existing) };
  // Where it was let go on the second note, when it snapped to a side there.
  const kept = style ? threadStyleToKeep(readThreadStyle(style)) : null;
  const link = await db.noteLink.create({ data: { userId, fromId, toId, style: kept ?? Prisma.DbNull }, select: THREAD });
  return { ok: true, note: toThread(link) };
}

/** A thread's look, or where it is tied: what is sent is laid over what it is; only what differs from the usual is kept. */
export async function updateThreadAction(id: string, patch: Partial<ThreadStyle>): Promise<Result<NoteThread>> {
  const userId = await me();
  if (!userId || typeof id !== 'string' || !patch || typeof patch !== 'object') return { ok: false, error: 'Không đổi được sợi chỉ.' };
  const t = await db.noteLink.findFirst({ where: { id, userId }, select: { style: true } });
  if (!t) return { ok: false, error: 'Không tìm thấy sợi chỉ.' };
  const style = readThreadStyle({ ...readThreadStyle(t.style), ...patch });
  const kept = threadStyleToKeep(style);
  const link = await db.noteLink.update({ where: { id }, data: { style: kept ?? Prisma.DbNull }, select: THREAD });
  return { ok: true, note: toThread(link) };
}

/**
 * One end of a thread moved to another note on the same board (its first note, or its second), tied there at the
 * side it was let go on (`at`; "auto": the side facing the other note).
 */
export async function retieThreadAction(id: string, which: 'from' | 'to', noteId: string, at: ThreadEnd = 'auto'): Promise<Result<NoteThread>> {
  const userId = await me();
  if (!userId || typeof id !== 'string' || typeof noteId !== 'string' || (which !== 'from' && which !== 'to')) return { ok: false, error: 'Không nối lại được.' };
  const t = await db.noteLink.findFirst({ where: { id, userId }, select: { fromId: true, toId: true, style: true, from: { select: { path: true } } } });
  if (!t) return { ok: false, error: 'Không tìm thấy sợi chỉ.' };
  const other = which === 'from' ? t.toId : t.fromId;
  if (noteId === other) return { ok: false, error: 'Hai đầu sợi chỉ không nối vào cùng một note.' };
  const note = await db.note.findFirst({ where: { id: noteId, userId, path: t.from.path }, select: { id: true } });
  if (!note) return { ok: false, error: 'Chỉ nối được note trên cùng một bảng.' };
  const fromId = which === 'from' ? noteId : t.fromId, toId = which === 'to' ? noteId : t.toId;
  const twin = await db.noteLink.findFirst({ where: { userId, id: { not: id }, OR: [{ fromId, toId }, { fromId: toId, toId: fromId }] }, select: { id: true } });
  if (twin) return { ok: false, error: 'Hai note này đã có sợi chỉ nối rồi.' };
  const style = threadStyleToKeep(readThreadStyle({ ...readThreadStyle(t.style), [which]: at }));
  const link = await db.noteLink.update({ where: { id }, data: { fromId, toId, style: style ?? Prisma.DbNull }, select: THREAD });
  return { ok: true, note: toThread(link) };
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
  const u = await who();
  if (u && !u.premium) return { ok: false, error: PREMIUM_ONLY };
  const userId = u?.id;
  const board = userId ? await lanesBoard(userId, boardId) : null;
  if (!userId || !board) return { ok: false, error: 'Không tìm thấy bảng.' };
  const seen = new Set<string>();
  const lanes = (Array.isArray(input) ? input : []).flatMap(l => {
    const id = typeof l?.id === 'string' && /^[\w-]{1,40}$/.test(l.id) ? l.id : '';
    const name = typeof l?.name === 'string' ? l.name.replace(/\s+/g, ' ').trim().slice(0, LANE_LIMITS.name) : '';
    if (!id || !name || seen.has(id)) return [];
    seen.add(id);
    return [{ id, name, emoji: isNoteIcon(l.emoji) ? l.emoji : '📝' }];
  });
  if (!lanes.length) return { ok: false, error: 'Bảng cần ít nhất một cột.' };
  if (lanes.length > LANE_LIMITS.lanes) return { ok: false, error: `Tối đa ${LANE_LIMITS.lanes} cột.` };
  const gone = board.lanes.map(l => l.id).filter(id => !seen.has(id));
  await db.$transaction([
    db.noteBoard.update({ where: { id: board.id }, data: { lanes } }),
    ...(gone.length ? [db.note.updateMany({ where: { userId, OR: [{ path: board.path }, { path: { startsWith: `${board.path}/p/` } }], lane: { in: gone } }, data: { lane: lanes[0].id } })] : []),
  ]);
  return { ok: true, note: lanes };
}

/** A new card at the end of a lane. */
export async function createLaneCardAction(boardId: string, lane: string, color?: string, page = ''): Promise<Result<LaneCard>> {
  const u = await who();
  if (u && !u.premium) return { ok: false, error: PREMIUM_ONLY };
  const userId = u?.id;
  const board = userId ? await lanesBoard(userId, boardId) : null;
  if (!userId || !board || typeof page !== 'string' || !(await pageOf(userId, board.path, page))) return { ok: false, error: 'Không tìm thấy bảng.' };
  if (!board.lanes.some(l => l.id === lane)) return { ok: false, error: 'Không tìm thấy cột.' };
  const path = pagePath(board.path, page);
  if (await db.note.count({ where: { userId, path } }) >= CARDS_PER_BOARD) return { ok: false, error: `Mỗi trang tối đa ${CARDS_PER_BOARD} thẻ.` };
  const c = (NOTE_COLORS as readonly string[]).includes(color ?? '') ? color as PageNoteColor : 'yellow';
  const order = await nextOrder(userId, path, lane);
  const number = await nextNumber(boardId);
  const n = await db.note.create({ data: { userId, path, lane, content: '', color: c, y: order, number }, select: { id: true } });
  return { ok: true, note: { id: n.id, lane, content: '', color: c, order, number } };
}

/** The next card number on a status board. */
async function nextNumber(boardId: string): Promise<number> {
  const b = await db.noteBoard.update({ where: { id: boardId }, data: { cardSeq: { increment: 1 } }, select: { cardSeq: true } });
  return b.cardSeq;
}

/** Moves a card to a lane, at an order the page worked out (halfway between the cards it was dropped between). */
export async function moveLaneCardAction(id: string, lane: string, order: number): Promise<Result<true>> {
  const userId = await me();
  if (!userId || typeof id !== 'string' || typeof lane !== 'string' || typeof order !== 'number' || !Number.isFinite(order)) {
    return { ok: false, error: 'Không chuyển được thẻ.' };
  }
  const card = await db.note.findFirst({ where: { id, userId, path: { startsWith: '/notes/lanes/' } }, select: { path: true } });
  const at = card ? splitPagePath(card.path!) : null;
  const board = at ? await lanesBoard(userId, at.board.slice('/notes/lanes/'.length)) : null;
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

/** A status board's card settings: text size, room inside cards, room between them. */
export async function setBoardSettingsAction(boardId: string, settings: Partial<BoardSettings>): Promise<Result<true>> {
  const userId = await me();
  if (!userId || typeof boardId !== 'string') return { ok: false, error: 'Không đổi được.' };
  const board = await db.noteBoard.findFirst({ where: { id: boardId, userId }, select: { settings: true } });
  if (!board) return { ok: false, error: 'Không tìm thấy bảng.' };
  const next = readBoardSettings({ ...readBoardSettings(board.settings), ...(settings && typeof settings === 'object' ? settings : {}) });
  await db.noteBoard.update({ where: { id: boardId }, data: { settings: next } });
  return { ok: true, note: true };
}

/** Many notes moved at once (a board laid out again): each one's own, on a page. */
export async function moveNotesAction(moves: { id: string; x: number; y: number }[]): Promise<Result<true>> {
  const userId = await me();
  if (!userId || !Array.isArray(moves) || moves.length > L.perPage) return { ok: false, error: 'Không xếp lại được.' };
  const ok = moves.filter(m => m && typeof m.id === 'string' && Number.isFinite(m.x) && Number.isFinite(m.y));
  await db.$transaction(ok.map(m => db.note.updateMany({ where: { id: m.id, userId, path: { not: null }, lane: null }, data: { x: clampX(m.x), y: clampY(m.y) } })));
  return { ok: true, note: true };
}

/** What kind of board a board path is, when it is one of the member's: the first board, or one of theirs. */
async function ownBoardKind(userId: string, board: string): Promise<'free' | 'lanes' | null> {
  if (board === '/notes/board') return 'free';
  const lanes = board.startsWith('/notes/lanes/');
  const id = board.slice(lanes ? '/notes/lanes/'.length : '/notes/board/'.length);
  const b = await db.noteBoard.findFirst({ where: { id, userId, kind: lanes ? 'lanes' : 'free' }, select: { id: true } });
  return b ? (lanes ? 'lanes' : 'free') : null;
}
const ownFreeBoard = async (userId: string, board: string) => (await ownBoardKind(userId, board)) === 'free';
/** Whether a page id is one of a board's further pages ("" is its first, always there). */
const pageOf = async (userId: string, board: string, page: string) =>
  !page || !!(await db.notePage.findFirst({ where: { id: page, userId, board, main: false }, select: { id: true } }));

/** A page of one of the member's free boards (its first page, or a further one of theirs), from its path. */
async function freeBoardPath(userId: string, path: unknown): Promise<string | null> {
  const at = typeof path === 'string' ? splitPagePath(path) : null;
  if (!at || !(await ownFreeBoard(userId, at.board))) return null;
  if (at.page && !(await db.notePage.findFirst({ where: { id: at.page, userId, board: at.board, main: false }, select: { id: true } }))) return null;
  return path as string;
}

/** Adds a page to a free board, at the end. */
export async function addPageAction(board: string): Promise<Result<BoardPage>> {
  const u = await who();
  if (u && !u.premium) return { ok: false, error: 'Thêm trang cho bảng là tính năng của Sổ note Premium.' };
  const userId = u?.id;
  const at = typeof board === 'string' ? splitPagePath(board) : null;
  if (!userId || !at || at.page || !(await ownBoardKind(userId, at.board))) return { ok: false, error: 'Không tìm thấy bảng.' };
  const count = await db.notePage.count({ where: { userId, board: at.board, main: false } });
  if (count + 1 >= PAGE_LIMITS.perBoard) return { ok: false, error: `Mỗi bảng tối đa ${PAGE_LIMITS.perBoard} trang.` };
  const { _max } = await db.notePage.aggregate({ where: { userId, board: at.board, main: false }, _max: { order: true } });
  const p = await db.notePage.create({ data: { userId, board: at.board, name: `Trang ${count + 2}`, order: (_max.order ?? 0) + 1 }, select: { id: true, name: true } });
  return { ok: true, note: { id: p.id, name: p.name, path: pagePath(at.board, p.id) } };
}

/** Renames a page of a free board; its first page too (id ""). */
export async function renamePageAction(board: string, id: string, name: string): Promise<Result<true>> {
  const userId = await me();
  const n = typeof name === 'string' ? name.trim().replace(/\s+/g, ' ').slice(0, PAGE_LIMITS.name) : '';
  const at = typeof board === 'string' ? splitPagePath(board) : null;
  if (!userId || !at || at.page || typeof id !== 'string' || !(await ownBoardKind(userId, at.board))) return { ok: false, error: 'Không tìm thấy trang.' };
  if (!n) return { ok: false, error: 'Trang cần có tên.' };
  if (!id) {
    const main = await db.notePage.findFirst({ where: { userId, board: at.board, main: true }, select: { id: true } });
    if (main) await db.notePage.update({ where: { id: main.id }, data: { name: n } });
    else await db.notePage.create({ data: { userId, board: at.board, name: n, main: true } });
    return { ok: true, note: true };
  }
  const { count } = await db.notePage.updateMany({ where: { id, userId, board: at.board, main: false }, data: { name: n } });
  return count ? { ok: true, note: true } : { ok: false, error: 'Không tìm thấy trang.' };
}

/** Puts a board's further pages in a new order (the first page stays first). */
export async function orderPagesAction(board: string, ids: string[]): Promise<Result<true>> {
  const userId = await me();
  if (!userId || typeof board !== 'string' || !Array.isArray(ids) || ids.length > PAGE_LIMITS.perBoard || ids.some(i => typeof i !== 'string')) return { ok: false, error: 'Không sắp xếp được trang.' };
  await db.$transaction(ids.map((id, i) => db.notePage.updateMany({ where: { id, userId, board, main: false }, data: { order: i + 1 } })));
  return { ok: true, note: true };
}

/** The pages of the board a page path is on, for the page to offer moving a note to another. */
export async function getPagesAction(path: string): Promise<BoardPage[]> {
  const userId = await me();
  const at = typeof path === 'string' ? splitPagePath(path) : null;
  if (!userId || !at || !(await ownBoardKind(userId, at.board))) return [];
  const rows = await db.notePage.findMany({ where: { userId, board: at.board }, orderBy: [{ order: 'asc' }, { createdAt: 'asc' }], select: { id: true, name: true, main: true }, take: 60 });
  const main = rows.find(r => r.main);
  return [{ id: '', name: main?.name ?? 'Trang 1', path: at.board }, ...rows.filter(r => !r.main).map(r => ({ id: r.id, name: r.name, path: pagePath(at.board, r.id) }))];
}

/** Moves a note (or a card) to another page of its board; the threads tying it to notes on its old page are cut. */
export async function moveNoteToPageAction(id: string, to: string): Promise<Result<true>> {
  const userId = await me();
  const there = typeof to === 'string' ? splitPagePath(to) : null;
  const note = userId && typeof id === 'string' ? await db.note.findFirst({ where: { id, userId }, select: { path: true } }) : null;
  const here = note?.path ? splitPagePath(note.path) : null;
  if (!userId || !there || !here || here.board !== there.board || note!.path === to
    || !(await ownBoardKind(userId, there.board)) || !(await pageOf(userId, there.board, there.page))) return { ok: false, error: 'Không chuyển được note.' };
  await db.$transaction([
    db.noteLink.deleteMany({ where: { userId, OR: [{ fromId: id }, { toId: id }] } }),
    db.note.update({ where: { id }, data: { path: to } }),
  ]);
  return { ok: true, note: true };
}

/** Throws a page of a free board away, with its notes and drawing. The first page stays. */
export async function deletePageAction(board: string, id: string): Promise<Result<true>> {
  const userId = await me();
  const at = typeof board === 'string' ? splitPagePath(board) : null;
  if (!userId || !at || at.page || typeof id !== 'string' || !id) return { ok: false, error: 'Không xoá được trang.' };
  const page = await db.notePage.findFirst({ where: { id, userId, board: at.board, main: false }, select: { id: true } });
  if (!page) return { ok: false, error: 'Không tìm thấy trang.' };
  const path = pagePath(at.board, id);
  await db.$transaction([
    db.note.deleteMany({ where: { userId, path } }),
    db.noteDrawing.deleteMany({ where: { userId, path } }),
    db.notePage.delete({ where: { id } }),
  ]);
  return { ok: true, note: true };
}

/** What the member drew on a free board. */
export async function getDrawingAction(path: string): Promise<Result<Mark[]>> {
  const userId = await me();
  const p = userId ? await freeBoardPath(userId, path) : null;
  if (!userId || !p) return { ok: false, error: 'Không tìm thấy bảng.' };
  const d = await db.noteDrawing.findUnique({ where: { userId_path: { userId, path: p } }, select: { strokes: true } });
  return { ok: true, note: readDrawing(d?.strokes) };
}

/** Keeps a free board's drawing, all of it (an empty one is thrown away). */
export async function saveDrawingAction(path: string, strokes: unknown): Promise<Result<true>> {
  const u = await who();
  const userId = u?.id;
  const p = userId ? await freeBoardPath(userId, path) : null;
  if (!userId || !p) return { ok: false, error: 'Không tìm thấy bảng.' };
  if (!mayStickOn(p, u!.premium)) return { ok: false, error: PREMIUM_ONLY };
  const clean = readDrawing(strokes).filter(m => !isPhoto(m) || isStoredImageUrl(m.u));
  if (!clean.length) await db.noteDrawing.deleteMany({ where: { userId, path: p } });
  else await db.noteDrawing.upsert({ where: { userId_path: { userId, path: p } }, create: { userId, path: p, strokes: clean }, update: { strokes: clean } });
  return { ok: true, note: true };
}

/* ── Calendar boards: notes on days ─────────────────────────────────────────────────────────────────────── */

async function calendarBoard(userId: string, id: unknown) {
  if (typeof id !== 'string' || !id) return null;
  const b = await db.noteBoard.findFirst({ where: { id, userId, kind: 'calendar' }, select: { id: true } });
  return b && { id: b.id, path: calendarPath(b.id) };
}

/** A new note at the end of a day on a calendar board. */
export async function createCalendarNoteAction(boardId: string, day: string, color?: string, content = ''): Promise<Result<CalendarNote>> {
  const u = await who();
  if (u && !u.premium) return { ok: false, error: PREMIUM_ONLY };
  const userId = u?.id;
  const board = userId ? await calendarBoard(userId, boardId) : null;
  if (!userId || !board) return { ok: false, error: 'Không tìm thấy lịch.' };
  if (!isDay(day)) return { ok: false, error: 'Ngày không hợp lệ.' };
  if (typeof content !== 'string' || content.length > L.content) return { ok: false, error: 'Nội dung không hợp lệ.' };
  const [all, that] = await Promise.all([db.note.count({ where: { userId, path: board.path } }), db.note.count({ where: { userId, path: board.path, day } })]);
  if (all >= CALENDAR_LIMITS.notes) return { ok: false, error: `Mỗi lịch tối đa ${CALENDAR_LIMITS.notes} note.` };
  if (that >= CALENDAR_LIMITS.perDay) return { ok: false, error: `Mỗi ngày tối đa ${CALENDAR_LIMITS.perDay} note.` };
  const c = (NOTE_COLORS as readonly string[]).includes(color ?? '') ? color as PageNoteColor : 'yellow';
  const last = await db.note.findFirst({ where: { userId, path: board.path, day }, orderBy: { y: 'desc' }, select: { y: true } });
  const order = (last?.y ?? 0) + 1;
  const text = cleanRich(content);
  const n = await db.note.create({ data: { userId, path: board.path, day, content: text, color: c, y: order }, select: { id: true } });
  return { ok: true, note: { id: n.id, day, content: text, color: c, order } };
}

/** Moves a note on a calendar to a day, at an order the page worked out. */
export async function moveCalendarNoteAction(id: string, day: string, order: number): Promise<Result<true>> {
  const userId = await me();
  if (!userId || typeof id !== 'string' || !isDay(day) || typeof order !== 'number' || !Number.isFinite(order)) return { ok: false, error: 'Không chuyển được note.' };
  const { count } = await db.note.updateMany({ where: { id, userId, path: { startsWith: '/notes/cal/' } }, data: { day, y: order } });
  return count ? { ok: true, note: true } : { ok: false, error: 'Không tìm thấy note.' };
}
