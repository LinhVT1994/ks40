'use client';

import { STYLE_BOX, StyleBoxBody } from '../StyleGrid';
import { NOTE_STYLES, useNoteStyle } from '../styles';

/**
 * The notebook's looks, to try on the landing page: the very box the notebook's settings open, set down on the page.
 * Choosing one restyles the whole page at once (its notes shake as they change), and it is kept, so the notebook
 * opens in it.
 */
export default function StylePicker() {
  const current = useNoteStyle();
  const on = NOTE_STYLES.find(s => s.key === current) ?? NOTE_STYLES[0];
  return (
    <div className="flex flex-col items-start gap-4">
      <div role="group" aria-label="Chọn phong cách note" className={`sticky-note-in ${STYLE_BOX}`}><StyleBoxBody /></div>
      <p className="note-hand px-1 text-[18px] text-muted" aria-live="polite">Đang xem: {on.emoji} {on.name}. Cả trang vừa đổi theo ✨</p>
    </div>
  );
}
