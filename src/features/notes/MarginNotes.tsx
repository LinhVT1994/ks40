'use client';

/*
 * Margin notes: the reader's own notes on an article, shown in the margin beside the passage they belong to, like
 * pencil notes in a book. Each is a small coloured tab level with its highlight; a click opens the note there, with
 * the passage it is about, to read, edit (in the notes pad) or find again in the notebook.
 *
 * Placed from the highlights themselves (mark[data-annotation-id]) inside the article's container, and placed again
 * when the article reflows. Tabs that would overlap are stacked down.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { NotebookPen, Pencil, X } from 'lucide-react';
import { paperOf, plainText, tiltOf } from './lib';
import { notesEntryUrl } from './host';

type MarginNote = { id: string; note: string | null; color: string; selectedText: string };
const GAP = 34;

export default function MarginNotes({ containerRef, notes, onEdit }: {
  containerRef: RefObject<HTMLElement | null>; notes: MarginNote[]; onEdit: (id: string) => void;
}) {
  const [tops, setTops] = useState<Record<string, number>>({});
  const [open, setOpen] = useState<string | null>(null);
  const card = useRef<HTMLDivElement>(null);

  const place = useCallback(() => {
    const box = containerRef.current;
    if (!box) return;
    const origin = box.getBoundingClientRect().top;
    const found = notes
      .map(n => {
        const mark = box.querySelector<HTMLElement>(`mark[data-annotation-id="${CSS.escape(n.id)}"]`);
        // In an option the reader has not picked: nowhere to put it.
        return mark && !mark.closest('[hidden]') ? { id: n.id, top: mark.getBoundingClientRect().top - origin } : null;
      })
      .filter((x): x is { id: string; top: number } => !!x)
      .sort((a, b) => a.top - b.top);
    const next: Record<string, number> = {};
    let last = -Infinity;
    for (const f of found) { const t = Math.max(f.top - 2, last + GAP); next[f.id] = t; last = t; }
    setTops(prev => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
  }, [containerRef, notes]);

  // The highlights are put in after the article renders, and move when it reflows: place the tabs then, and again.
  useLayoutEffect(() => {
    const box = containerRef.current;
    if (!box) return;
    const raf = requestAnimationFrame(place);
    const later = setTimeout(place, 400);
    const ro = new ResizeObserver(() => place());
    ro.observe(box);
    const mo = new MutationObserver(() => place());
    mo.observe(box, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] });
    return () => { cancelAnimationFrame(raf); clearTimeout(later); ro.disconnect(); mo.disconnect(); };
  }, [containerRef, place]);

  // An opened note is brought fully into view.
  useEffect(() => {
    if (open) card.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(null); };
    const onDown = (e: MouseEvent) => {
      const t = e.target as HTMLElement;
      if (card.current?.contains(t) || t.closest('[data-margin-tab]')) return;
      setOpen(null);
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('mousedown', onDown);
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('mousedown', onDown); };
  }, [open]);

  const shown = notes.filter(n => tops[n.id] !== undefined);
  if (!shown.length) return null;
  const current = shown.find(n => n.id === open);

  return (
    <div aria-label="Ghi chú của bạn bên lề" data-focus-hide>
      {shown.map(n => {
        const paper = paperOf(n.color);
        const on = n.id === open;
        return (
          <button key={n.id} type="button" data-margin-tab onClick={() => setOpen(on ? null : n.id)} aria-expanded={on}
            title={plainText(n.note).slice(0, 90)} aria-label="Mở ghi chú bên lề"
            className={`note-wiggle absolute z-30 flex h-8 w-8 items-center justify-center rounded-xl text-[16px] ring-2 ring-white/80 dark:ring-white/10 shadow-[0_4px_12px_-6px_rgb(0_0_0/0.35)] transition-all duration-200 -right-3.5 md:-right-11 xl:-right-12 ${
              on ? 'scale-105' : 'hover:-translate-x-0.5'}`}
            style={{ top: tops[n.id], background: paper.strip, rotate: on ? '0deg' : `${tiltOf(n.id, 8)}deg`, boxShadow: on ? `0 0 0 3px ${paper.dot}` : undefined }}>
            <span aria-hidden>{paper.emoji}</span>
          </button>
        );
      })}

      {current && (() => {
        const paper = paperOf(current.color);
        return (
          <div ref={card} role="dialog" aria-label="Ghi chú bên lề"
            className="note-paper note-tilt sticky-note-in absolute z-40 w-[min(300px,calc(100vw-2rem))] shadow-[0_22px_44px_-20px_rgb(0_0_0/0.5),0_2px_6px_-2px_rgb(0_0_0/0.15)] right-0 md:-right-11 xl:-right-12"
            style={{ top: tops[current.id] + 46, color: paper.ink, ['--paper' as string]: paper.bg, ['--tape' as string]: paper.tape, ['--tilt' as string]: `${tiltOf(current.id, 1.5)}deg` }}>
            <span className="note-tape" aria-hidden />
            <div className="flex h-10 items-end gap-1.5 px-3.5 pb-0.5">
              <span className="note-hand text-[17px] opacity-70">{paper.emoji} Ghi chú của bạn</span>
              <button type="button" onClick={() => setOpen(null)} aria-label="Đóng" className="ml-auto flex h-6 w-6 items-center justify-center rounded-md opacity-60 hover:bg-black/10 hover:opacity-100"><X size={14} /></button>
            </div>
            <div className="max-h-72 overflow-auto px-4 pb-3 pt-2">
              {current.selectedText && (
                <p className="mb-2.5 border-l-2 pl-2.5 text-[12.5px] italic leading-snug opacity-70" style={{ borderColor: paper.dot }}>
                  “{current.selectedText.length > 160 ? current.selectedText.slice(0, 160) + '…' : current.selectedText}”
                </p>
              )}
              <p className="note-hand whitespace-pre-wrap text-[19px] leading-[1.4]">{plainText(current.note) || 'Chưa có nội dung.'}</p>
            </div>
            <div className="flex items-center gap-1 border-t border-dashed border-black/10 px-2 py-1.5 pr-6 text-[12.5px]">
              <button type="button" onClick={() => { setOpen(null); onEdit(current.id); }}
                className="flex items-center gap-1.5 rounded-md px-2 py-1 font-medium hover:bg-black/10"><Pencil size={13} />Sửa</button>
              <a href={notesEntryUrl()} className="ml-auto flex items-center gap-1.5 rounded-md px-2 py-1 opacity-80 hover:bg-black/10 hover:opacity-100"><NotebookPen size={13} />Sổ note</a>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
