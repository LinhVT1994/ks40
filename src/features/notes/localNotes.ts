'use client';

/*
 * Notes kept in the browser, not in an account: those of someone using Sổ note anonymously (not signed in), kept
 * in localStorage until the browser's data is cleared. Every tab sees the same list, and once they sign in the
 * notebook offers to bring them into the account.
 */
import { useSyncExternalStore } from 'react';
import { LOOSE_LIMIT, NOTE_COLORS, PAGE_NOTE_LIMITS as L, type LooseNote } from './lib';

const EMPTY: LooseNote[] = [];
const now = () => new Date().toISOString();
const colorOf = (c: string) => ((NOTE_COLORS as readonly string[]).includes(c) ? c : 'yellow');

function createStore(storage: () => Storage, key: string, prefix: string, where: string) {
  const changed = `lenote:notes-changed:${key}`;
  let cache: { raw: string | null; notes: LooseNote[] } = { raw: null, notes: [] };

  function read(): LooseNote[] {
    let raw: string | null = null;
    try { raw = storage().getItem(key); } catch { return EMPTY; }
    if (raw === cache.raw) return cache.notes;
    let notes: LooseNote[] = [];
    try {
      const v = JSON.parse(raw ?? '[]');
      if (Array.isArray(v)) notes = v.filter(n => n && typeof n.id === 'string' && typeof n.content === 'string');
    } catch { /* a spoilt list is started afresh */ }
    cache = { raw, notes };
    return notes;
  }

  function write(notes: LooseNote[]) {
    try {
      if (notes.length) storage().setItem(key, JSON.stringify(notes)); else storage().removeItem(key);
    } catch {
      throw new Error('Trình duyệt không cho lưu thêm (bộ nhớ đầy hoặc bị chặn).');
    }
    window.dispatchEvent(new Event(changed));
  }

  function subscribe(on: () => void) {
    const storageEvent = (e: StorageEvent) => { if (e.key === key || e.key === null) on(); };
    window.addEventListener(changed, on);
    window.addEventListener('storage', storageEvent);
    return () => { window.removeEventListener(changed, on); window.removeEventListener('storage', storageEvent); };
  }

  return {
    /** Whether an id is one of this shelf's. */
    owns: (id: string) => id.startsWith(prefix),
    /** The notes, newest first; none while the page is drawn on the server. */
    useNotes: () => useSyncExternalStore(subscribe, read, () => EMPTY),
    all: read,
    get: (id: string) => read().find(n => n.id === id) ?? null,
    add(content: string, color: string): LooseNote {
      const notes = read();
      if (notes.length >= LOOSE_LIMIT) throw new Error(`Đã có ${LOOSE_LIMIT} note ${where}, xoá bớt rồi viết tiếp nhé.`);
      if (content.length > L.content) throw new Error(`Note dài tối đa ${L.content} ký tự.`);
      const at = now();
      const note: LooseNote = { id: `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`, content, color: colorOf(color), pinned: false, createdAt: at, updatedAt: at };
      write([note, ...notes]);
      return note;
    },
    /** Changes a note; a pin or a move is not an edit, so it keeps its place among the newest. */
    update(id: string, patch: Partial<Pick<LooseNote, 'content' | 'color' | 'pinned' | 'x' | 'y' | 'due' | 'look' | 'collapsed' | 'width' | 'height' | 'textSize'>>) {
      if (patch.content !== undefined && patch.content.length > L.content) throw new Error(`Note dài tối đa ${L.content} ký tự.`);
      const edit = patch.content !== undefined || patch.color !== undefined;
      const notes = read().map(n => (n.id === id ? { ...n, ...patch, ...(patch.color && { color: colorOf(patch.color) }), ...(edit && { updatedAt: now() }) } : n));
      write(notes.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)));
    },
    remove: (id: string) => write(read().filter(n => n.id !== id)),
    clear: () => write([]),
  };
}

/** A guest's notes: this browser's, for good. */
export const browserNotes = createStore(() => localStorage, 'notes:guest:v1', 'local-', 'trong trình duyệt');

export const isLocalId = browserNotes.owns;
export const useLocalNotes = browserNotes.useNotes;
export const getLocalNote = browserNotes.get;
export const addLocalNote = browserNotes.add;
export const updateLocalNote = browserNotes.update;
export const removeLocalNote = browserNotes.remove;
export const clearLocalNotes = browserNotes.clear;
