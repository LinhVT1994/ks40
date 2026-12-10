'use client';

/** The emotion library, in a small popover: groups, the ones used lately first, a click puts one in. */
import { useEffect, useRef, useState } from 'react';
import { Smile } from 'lucide-react';
import { EMOTION_GROUPS } from './emotions';

const RECENT = 'lenote:emotions-recent';
const readRecent = (): string[] => { try { const v = JSON.parse(localStorage.getItem(RECENT) ?? '[]'); return Array.isArray(v) ? v.filter(x => typeof x === 'string').slice(0, 16) : []; } catch { return []; } };

export function EmotionButton({ onPick, className = '' }: { onPick: (emoji: string) => void; className?: string }) {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<string>('recent');
  const [recent, setRecent] = useState<string[]>([]);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !box.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('mousedown', close);
    window.addEventListener('keydown', close);
    return () => { window.removeEventListener('mousedown', close); window.removeEventListener('keydown', close); };
  }, [open]);

  const toggle = () => {
    if (!open) { const r = readRecent(); setRecent(r); setTab(r.length ? 'recent' : EMOTION_GROUPS[0].key); }
    setOpen(o => !o);
  };
  const pick = (e: string) => {
    const r = [e, ...readRecent().filter(x => x !== e)].slice(0, 16);
    try { localStorage.setItem(RECENT, JSON.stringify(r)); } catch { /* private mode */ }
    setRecent(r);
    onPick(e);
  };
  const items = tab === 'recent' ? recent : EMOTION_GROUPS.find(g => g.key === tab)?.items ?? [];
  const name = tab === 'recent' ? 'Dùng gần đây' : EMOTION_GROUPS.find(g => g.key === tab)?.name;

  return (
    <div ref={box} className="relative" onPointerDown={e => e.stopPropagation()}>
      {/* The button keeps the caret where it was in the text: a mousedown would move the focus. */}
      <button type="button" onMouseDown={e => e.preventDefault()} onClick={toggle} aria-expanded={open} aria-label="Chèn icon cảm xúc" title="Chèn icon cảm xúc"
        className={`flex h-6 w-6 items-center justify-center rounded-full transition hover:bg-black/10 ${open ? 'bg-black/10' : ''} ${className}`}>
        <Smile size={14} />
      </button>
      {open && (
        <div role="dialog" aria-label="Icon cảm xúc" onMouseDown={e => e.preventDefault()}
          className="sticky-note-in absolute right-0 top-8 z-[120] w-[276px] rounded-2xl bg-white p-2 text-zinc-800 shadow-[0_18px_40px_-16px_rgb(0_0_0/0.45)] ring-1 ring-black/10 dark:bg-zinc-900 dark:text-zinc-100 dark:ring-white/10">
          <div className="flex gap-0.5 border-b border-black/[0.06] pb-1.5 dark:border-white/10" role="tablist">
            {recent.length > 0 && (
              <button type="button" role="tab" aria-selected={tab === 'recent'} title="Dùng gần đây" onClick={() => setTab('recent')}
                className={`flex h-7 flex-1 items-center justify-center rounded-lg text-[13px] transition ${tab === 'recent' ? 'bg-black/[0.07] dark:bg-white/15' : 'opacity-60 hover:opacity-100'}`}>🕘</button>
            )}
            {EMOTION_GROUPS.map(g => (
              <button key={g.key} type="button" role="tab" aria-selected={tab === g.key} title={g.name} aria-label={g.name} onClick={() => setTab(g.key)}
                className={`flex h-7 flex-1 items-center justify-center rounded-lg text-[15px] transition ${tab === g.key ? 'bg-black/[0.07] dark:bg-white/15' : 'opacity-60 grayscale-[.4] hover:opacity-100 hover:grayscale-0'}`}>{g.tab}</button>
            ))}
          </div>
          <p className="px-1 pb-1 pt-1.5 text-[11px] font-medium text-zinc-500">{name}</p>
          <div className="grid max-h-[188px] grid-cols-8 gap-0.5 overflow-y-auto">
            {items.map(e => (
              <button key={e} type="button" onClick={() => pick(e)} aria-label={`Chèn ${e}`}
                className="flex h-8 items-center justify-center rounded-lg text-[19px] leading-none transition hover:scale-125 hover:bg-black/[0.05] dark:hover:bg-white/10">{e}</button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
