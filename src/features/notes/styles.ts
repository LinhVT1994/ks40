'use client';

/*
 * The looks notes can take: one choice for the whole note feature (the notebook and its board, sticky notes and
 * margin notes on Lenote's pages). It is kept in the browser and set as <html data-note-style="…">; globals.css
 * draws each look from there. "paper" (pastel sticky notes and washi tape) is the default and needs no attribute.
 */
import { useSyncExternalStore } from 'react';

import { NOTE_STYLES, NOTE_STYLE_KEY as KEY, type NoteStyle } from './styleList';

export { NOTE_STYLES, type NoteStyle };

const EVENT = 'lenote:note-style';
const isStyle = (v: unknown): v is NoteStyle => NOTE_STYLES.some(s => s.key === v);

export function readNoteStyle(): NoteStyle {
  try { const v = localStorage.getItem(KEY); return isStyle(v) ? v : 'paper'; } catch { return 'paper'; }
}

/** Put a look on the page: the attribute the CSS reads (none for the default). */
export function applyNoteStyle(style: NoteStyle) {
  if (style === 'paper') delete document.documentElement.dataset.noteStyle;
  else document.documentElement.dataset.noteStyle = style;
}

/** Choose a look: kept, put on the page, and told to every part that shows it (and other tabs). */
export function setNoteStyle(style: NoteStyle) {
  try { localStorage.setItem(KEY, style); } catch { /* private mode: for this page only */ }
  applyNoteStyle(style);
  window.dispatchEvent(new Event(EVENT));
}

function subscribe(onChange: () => void) {
  const onStorage = (e: StorageEvent) => { if (e.key === KEY) { applyNoteStyle(readNoteStyle()); onChange(); } };
  window.addEventListener(EVENT, onChange);
  window.addEventListener('storage', onStorage);
  return () => { window.removeEventListener(EVENT, onChange); window.removeEventListener('storage', onStorage); };
}

/** The chosen look, following changes. */
export function useNoteStyle(): NoteStyle {
  return useSyncExternalStore(subscribe, readNoteStyle, () => 'paper');
}

