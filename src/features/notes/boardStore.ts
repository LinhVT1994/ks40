'use client';

/*
 * Where a board's notes and threads are kept, behind one face, so the same board (StickyNotes) works either way:
 *  - serverStore: a member's, in their account (the server actions);
 *  - localStore: someone using Sổ note anonymously, in this browser. The notes are the ones in localNotes (the list
 *    shows them too), with where each sits and its size; the threads are kept beside them.
 */
import {
  createPageNoteAction, deletePageNoteAction, getDrawingAction, getPageNotesAction, saveDrawingAction, getThreadsAction, linkNotesAction, moveNotesAction,
  retieThreadAction, unlinkNotesAction, updatePageNoteAction, updateThreadAction, type NoteThread,
} from './actions';
import { browserNotes } from './localNotes';
import { SAMPLE_THREADS, sampleDrawing, sampleDrop, sampleNotes } from './sampleBoard';
import { boardX, readDrawing, type Mark } from './drawing';
import {
  NOTE_COLORS, NOTE_WIDTH, readDue, readLook, readNoteHeight, readNoteWidth, readTextSize, readThreadStyle,
  type LooseNote, type PageNote, type PageNoteColor, type ThreadEnd, type ThreadStyle,
} from './lib';

export type Result<T> = { ok: true; note: T } | { ok: false; error: string };
type NotePatch = Partial<Pick<PageNote, 'content' | 'color' | 'x' | 'y' | 'collapsed' | 'width' | 'height' | 'textSize' | 'look' | 'due'>>;

export type BoardStore = {
  notes(path: string): Promise<PageNote[]>;
  threads(path: string): Promise<NoteThread[]>;
  create(input: { path: string; x: number; y: number; color?: string }): Promise<Result<PageNote>>;
  update(id: string, patch: NotePatch): Promise<Result<true>>;
  remove(id: string): Promise<Result<true>>;
  move(moves: { id: string; x: number; y: number }[]): Promise<Result<true>>;
  link(fromId: string, toId: string, style?: Partial<ThreadStyle>): Promise<Result<NoteThread>>;
  restyle(id: string, patch: Partial<ThreadStyle>): Promise<Result<NoteThread>>;
  retie(id: string, which: 'from' | 'to', noteId: string, at: ThreadEnd): Promise<Result<NoteThread>>;
  unlink(id: string): Promise<Result<true>>;
};

/** Where a free board's drawing is kept (DrawLayer). */
export type DrawingStore = {
  load(path: string): Promise<Result<Mark[]>>;
  save(path: string, marks: Mark[]): Promise<Result<true>>;
};
export const serverDrawings: DrawingStore = { load: getDrawingAction, save: saveDrawingAction };

export const serverStore: BoardStore = {
  notes: getPageNotesAction, threads: getThreadsAction, create: createPageNoteAction, update: updatePageNoteAction,
  remove: deletePageNoteAction, move: moveNotesAction, link: linkNotesAction, restyle: updateThreadAction,
  retie: retieThreadAction, unlink: unlinkNotesAction,
};

/* ── In this browser ─────────────────────────────────────────────────────────────────────────────────────────────── */

/** Notes on an anonymous board at most: the newest; all of them are in the list. */
export const LOCAL_BOARD_MOST = 30;
const THREADS_KEY = 'notes:guest:threads:v1';
/** Set once the sample board was laid: thrown away, it doesn't come back. */
const SAMPLE_KEY = 'notes:guest:sample:v1';
const THREADS_MOST = 200;
const DRAWING_KEY = 'notes:guest:drawing:v1';

/** Someone anonymous's drawing on their board, in this browser. Images can't be put on it (they would be uploaded). */
export const localDrawings: DrawingStore = {
  async load() {
    try { return { ok: true, note: readDrawing(JSON.parse(localStorage.getItem(DRAWING_KEY) ?? '[]')).filter(m => !('u' in m)) }; } catch { return { ok: true, note: [] }; }
  },
  async save(_path, marks) {
    try {
      const keep = readDrawing(marks).filter(m => !('u' in m));
      if (keep.length) localStorage.setItem(DRAWING_KEY, JSON.stringify(keep)); else localStorage.removeItem(DRAWING_KEY);
      return { ok: true, note: true };
    } catch { return { ok: false, error: 'Trình duyệt không cho lưu thêm (bộ nhớ đầy hoặc bị chặn).' }; }
  },
};

const fail = (e: unknown, or: string): { ok: false; error: string } => ({ ok: false, error: e instanceof Error ? e.message : or });

/** A note as the board draws it. One never placed takes its turn in rows across the top. */
function toPageNote(n: LooseNote, i: number, boardW: number): PageNote {
  const perRow = Math.max(1, Math.floor((boardW - 32) / (NOTE_WIDTH.usual + 28)));
  return {
    id: n.id, content: n.content,
    color: (NOTE_COLORS as readonly string[]).includes(n.color) ? (n.color as PageNoteColor) : 'yellow',
    x: n.x ?? boardX(24 + (i % perRow) * (NOTE_WIDTH.usual + 28), boardW),
    y: n.y ?? 130 + Math.floor(i / perRow) * 250,
    collapsed: !!n.collapsed, width: readNoteWidth(n.width), height: readNoteHeight(n.height),
    textSize: readTextSize(n.textSize), look: readLook(n.look), due: readDue(n.due),
  };
}

function readThreads(): NoteThread[] {
  try {
    const v = JSON.parse(localStorage.getItem(THREADS_KEY) ?? '[]');
    if (!Array.isArray(v)) return [];
    return v.filter(t => t && typeof t.id === 'string' && typeof t.fromId === 'string' && typeof t.toId === 'string')
      .map(t => ({ id: t.id, fromId: t.fromId, toId: t.toId, style: readThreadStyle(t.style) }));
  } catch { return []; }
}
function writeThreads(ts: NoteThread[]) {
  try {
    if (ts.length) localStorage.setItem(THREADS_KEY, JSON.stringify(ts)); else localStorage.removeItem(THREADS_KEY);
  } catch {
    throw new Error('Trình duyệt không cho lưu thêm (bộ nhớ đầy hoặc bị chặn).');
  }
}
/** A change to one thread, kept; the thread as it is now. */
function changeThread(id: string, change: (t: NoteThread) => NoteThread): Result<NoteThread> {
  const ts = readThreads();
  const was = ts.find(t => t.id === id);
  if (!was) return { ok: false, error: 'Không thấy sợi chỉ này.' };
  const now = change(was);
  try { writeThreads(ts.map(t => (t.id === id ? now : t))); } catch (e) { return fail(e, 'Không lưu được.'); }
  return { ok: true, note: now };
}
/** The first time, on an empty board: the sample notes and their threads (sampleBoard.ts). */
export function laySample() {
  try {
    if (localStorage.getItem(SAMPLE_KEY) || browserNotes.all().length) return;
    localStorage.setItem(SAMPLE_KEY, '1');
    const ids = new Map<string, string>();
    const today = new Date();
    // Laid last first: the list shows the newest first, so it reads in the board's order.
    // In the middle of what shows of the board, up and down as well.
    const board = document.querySelector<HTMLElement>('[data-note-board]');
    const drop = sampleDrop(window.innerHeight - Math.max(0, board?.getBoundingClientRect().top ?? 64));
    for (const s of [...sampleNotes(drop)].reverse()) {
      const n = browserNotes.add(s.content, s.color);
      const due = s.dueIn === undefined ? null
        : new Date(today.getFullYear(), today.getMonth(), today.getDate() + s.dueIn).toLocaleDateString('sv-SE');
      browserNotes.update(n.id, { x: s.x, y: s.y, width: s.width, textSize: s.textSize, look: s.look, due });
      ids.set(s.key, n.id);
    }
    writeThreads(SAMPLE_THREADS.map((t, i) => ({ id: `local-t-sample${i}`, fromId: ids.get(t.from)!, toId: ids.get(t.to)!, style: readThreadStyle(t.style) })));
    if (!localStorage.getItem(DRAWING_KEY)) localStorage.setItem(DRAWING_KEY, JSON.stringify(readDrawing(sampleDrawing(drop))));
  } catch { /* no room in the browser: an empty board, then */ }
}

const surfaceW = () => document.querySelector<HTMLElement>('[data-note-board]')?.clientWidth || document.documentElement.clientWidth;

export const localStore: BoardStore = {
  async notes() {
    laySample();
    const w = surfaceW();
    return browserNotes.all().slice(0, LOCAL_BOARD_MOST).map((n, i) => toPageNote(n, i, w));
  },
  async threads() {
    // A thread whose note was thrown away elsewhere (from the list) is gone with it.
    const ids = new Set(browserNotes.all().slice(0, LOCAL_BOARD_MOST).map(n => n.id));
    return readThreads().filter(t => ids.has(t.fromId) && ids.has(t.toId));
  },
  async create({ x, y, color }) {
    if (browserNotes.all().length >= LOCAL_BOARD_MOST) return { ok: false, error: `Bảng dán tối đa ${LOCAL_BOARD_MOST} tờ khi ẩn danh. Đăng nhập để dán thoả thích.` };
    try {
      const n = browserNotes.add('', color ?? 'yellow');
      browserNotes.update(n.id, { x, y: Math.round(y) });
      return { ok: true, note: toPageNote({ ...n, x, y: Math.round(y) }, 0, surfaceW()) };
    } catch (e) { return fail(e, 'Không dán được note.'); }
  },
  async update(id, patch) {
    try { browserNotes.update(id, patch); return { ok: true, note: true }; } catch (e) { return fail(e, 'Không lưu được.'); }
  },
  async remove(id) {
    try {
      browserNotes.remove(id);
      writeThreads(readThreads().filter(t => t.fromId !== id && t.toId !== id));
      return { ok: true, note: true };
    } catch (e) { return fail(e, 'Không xoá được.'); }
  },
  async move(moves) {
    try { for (const m of moves) browserNotes.update(m.id, { x: m.x, y: Math.round(m.y) }); return { ok: true, note: true }; } catch (e) { return fail(e, 'Không lưu được.'); }
  },
  async link(fromId, toId, style) {
    const ts = readThreads();
    if (fromId === toId || !browserNotes.get(fromId) || !browserNotes.get(toId)) return { ok: false, error: 'Không nối được.' };
    const twin = ts.find(t => (t.fromId === fromId && t.toId === toId) || (t.fromId === toId && t.toId === fromId));
    if (twin) return { ok: true, note: twin };
    if (ts.length >= THREADS_MOST) return { ok: false, error: `Tối đa ${THREADS_MOST} sợi chỉ.` };
    const t: NoteThread = { id: `local-t${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, fromId, toId, style: readThreadStyle(style ?? {}) };
    try { writeThreads([...ts, t]); } catch (e) { return fail(e, 'Không nối được.'); }
    return { ok: true, note: t };
  },
  async restyle(id, patch) {
    return changeThread(id, t => ({ ...t, style: readThreadStyle({ ...t.style, ...patch }) }));
  },
  async retie(id, which, noteId, at) {
    const t = readThreads().find(x => x.id === id);
    if (!t || !browserNotes.get(noteId)) return { ok: false, error: 'Không nối được.' };
    const other = which === 'from' ? t.toId : t.fromId;
    if (other === noteId) return { ok: false, error: 'Hai đầu sợi chỉ không buộc vào cùng một note.' };
    if (readThreads().some(x => x.id !== id && ((x.fromId === noteId && x.toId === other) || (x.fromId === other && x.toId === noteId)))) return { ok: false, error: 'Hai note này đã nối với nhau rồi.' };
    return changeThread(id, x => ({ ...x, [which === 'from' ? 'fromId' : 'toId']: noteId, style: readThreadStyle({ ...x.style, [which]: at }) }));
  },
  async unlink(id) {
    try { writeThreads(readThreads().filter(t => t.id !== id)); return { ok: true, note: true }; } catch (e) { return fail(e, 'Không cắt được.'); }
  },
};
