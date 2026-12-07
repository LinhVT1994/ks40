'use client';

import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { X } from 'lucide-react';
import { cleanTags, TAG_LIMITS } from '../lib/tags';
import { suggestPromptTagsAction } from '../actions/manage';

/** Tags as chips: Enter or a comma adds what was typed; tags already on Lenote are suggested while typing. */
export default function TagInput({ value, onChange }: { value: string[]; onChange: (tags: string[]) => void }) {
  const [text, setText] = useState('');
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const full = value.length >= TAG_LIMITS.count;

  useEffect(() => {
    clearTimeout(timer.current);
    const q = text.trim();
    if (!q) return;
    timer.current = setTimeout(async () => {
      const found = await suggestPromptTagsAction(q).catch(() => []);
      const taken = new Set(cleanTags(value).map(t => t.slug));
      setSuggestions(found.filter(s => !taken.has(cleanTags([s])[0]?.slug ?? '')));
    }, 200);
    return () => clearTimeout(timer.current);
  }, [text, value]);

  const add = (raw: string) => {
    const next = cleanTags([...value, ...raw.split(',')]).map(t => t.name);
    onChange(next);
    setText('');
    setSuggestions([]);
  };

  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if ((e.key === 'Enter' || e.key === ',') && text.trim()) { e.preventDefault(); add(text); }
    else if (e.key === 'Backspace' && !text && value.length) onChange(value.slice(0, -1));
  };

  return (
    <div className="relative">
      <div className="flex min-h-12 flex-wrap items-center gap-1.5 rounded-xl border border-zinc-300 bg-white px-3 py-2 transition focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/20 dark:border-white/10 dark:bg-white/5">
        {value.map(t => (
          <span key={t} className="inline-flex items-center gap-1 rounded-full bg-primary/10 py-0.5 pl-2.5 pr-1 text-sm text-primary">
            #{t}
            <button type="button" onClick={() => onChange(value.filter(x => x !== t))} aria-label={`Bỏ tag ${t}`} className="rounded-full p-0.5 hover:bg-primary/15">
              <X size={12} />
            </button>
          </span>
        ))}
        {!full && (
          <input value={text} onChange={e => { setText(e.target.value); if (!e.target.value.trim()) setSuggestions([]); }} onKeyDown={onKey}
            onBlur={() => { if (text.trim()) add(text); }} maxLength={TAG_LIMITS.length}
            placeholder={value.length ? 'Thêm tag' : 'Ví dụ: chatgpt, email, excel'}
            className="min-w-[8rem] flex-1 bg-transparent py-1 text-[15px] text-zinc-800 outline-none placeholder:text-zinc-400 dark:text-white" />
        )}
      </div>
      {suggestions.length > 0 && (
        <ul className="absolute z-10 mt-1 w-full overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-lg dark:border-white/10 dark:bg-zinc-900">
          {suggestions.map(s => (
            <li key={s}>
              <button type="button" onMouseDown={e => { e.preventDefault(); add(s); }}
                className="block w-full px-4 py-2 text-left text-sm text-zinc-700 hover:bg-zinc-50 dark:text-slate-200 dark:hover:bg-white/5">#{s}</button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
