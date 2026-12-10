'use client';

/*
 * The icon library, as a panel: emojis in groups, line icons, and the ones picked lately (kept in this browser).
 * The caller places the panel; picking calls onPick.
 */
import { useState, useSyncExternalStore } from 'react';
import { PenLine, Search } from 'lucide-react';
import { EMOJI_GROUPS, LINE_ICONS, LINE_PREFIX } from './icons';
import NoteIcon from './NoteIcon';

const RECENT_KEY = 'lenote:note-icons-recent';
const listeners = new Set<() => void>();
const readRecent = () => { try { return localStorage.getItem(RECENT_KEY) ?? '[]'; } catch { return '[]'; } };
const subscribe = (on: () => void) => { listeners.add(on); return () => listeners.delete(on); };
function remember(v: string) {
  try {
    const now = (JSON.parse(readRecent()) as string[]).filter(x => x !== v);
    localStorage.setItem(RECENT_KEY, JSON.stringify([v, ...now].slice(0, 14)));
    listeners.forEach(l => l());
  } catch { /* private mode: no recents */ }
}

type Tab = 'recent' | 'line' | (typeof EMOJI_GROUPS)[number]['key'];

export default function IconPicker({ value, onPick, cols = 7 }: { value: string; onPick: (v: string) => void; cols?: number }) {
  const recent = JSON.parse(useSyncExternalStore(subscribe, readRecent, () => '[]')) as string[];
  const [tab, setTab] = useState<Tab>(() => (value.startsWith(LINE_PREFIX) ? 'line' : EMOJI_GROUPS.find(g => (g.items as readonly string[]).includes(value))?.key ?? 'work'));
  const [q, setQ] = useState('');

  const query = q.trim().toLowerCase();
  const items: readonly string[] = query
    ? LINE_ICONS.filter(n => n.toLowerCase().includes(query)).map(n => LINE_PREFIX + n)
    : tab === 'recent' ? recent
    : tab === 'line' ? LINE_ICONS.map(n => LINE_PREFIX + n)
    : EMOJI_GROUPS.find(g => g.key === tab)!.items;
  const pick = (v: string) => { remember(v); onPick(v); };
  const tabBtn = (key: Tab, label: string, face: React.ReactNode) => (
    <button key={key} type="button" role="tab" aria-selected={!query && tab === key} title={label} aria-label={label} onClick={() => { setTab(key); setQ(''); }}
      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[15px] transition ${!query && tab === key ? 'bg-ink/10 ring-1 ring-ink/15' : 'opacity-70 hover:bg-black/5 hover:opacity-100 dark:hover:bg-white/10'}`}>{face}</button>
  );

  return (
    <div className="space-y-2" data-icon-picker>
      <label className="flex items-center gap-1.5 rounded-lg bg-black/[0.04] px-2 py-1 dark:bg-white/[0.07]">
        <Search className="h-3.5 w-3.5 text-muted" aria-hidden />
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="Tìm icon nét (rocket, book…)" aria-label="Tìm icon"
          className="min-w-0 flex-1 bg-transparent text-[12.5px] text-ink outline-none placeholder:text-muted" />
      </label>
      <div role="tablist" aria-label="Nhóm icon" className="flex gap-0.5 overflow-x-auto pb-0.5">
        {recent.length > 0 && tabBtn('recent', 'Dùng gần đây', '🕘')}
        {EMOJI_GROUPS.map(g => tabBtn(g.key, g.name, g.tab))}
        {tabBtn('line', 'Icon nét', <PenLine className="h-4 w-4" />)}
      </div>
      <p className="px-0.5 text-[11px] font-medium text-muted">
        {query ? `Icon nét khớp “${q.trim()}”` : tab === 'recent' ? 'Dùng gần đây' : tab === 'line' ? 'Icon nét' : EMOJI_GROUPS.find(g => g.key === tab)!.name}
      </p>
      <div className="grid max-h-44 gap-0.5 overflow-y-auto" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }} role="listbox" aria-label="Icon">
        {items.map(v => (
          <button key={v} type="button" role="option" aria-selected={v === value} onClick={() => pick(v)}
            aria-label={v.startsWith(LINE_PREFIX) ? `Icon ${v.slice(LINE_PREFIX.length)}` : `Biểu tượng ${v}`}
            className={`flex aspect-square items-center justify-center rounded-lg text-ink transition hover:scale-110 hover:bg-black/5 dark:hover:bg-white/10 ${v === value ? 'bg-ink/10 ring-1 ring-ink/25' : ''}`}>
            <NoteIcon value={v} size={v.startsWith(LINE_PREFIX) ? 17 : 18} />
          </button>
        ))}
        {!items.length && <p className="col-span-full py-4 text-center text-[12px] text-muted">Chưa có icon nào</p>}
      </div>
    </div>
  );
}
