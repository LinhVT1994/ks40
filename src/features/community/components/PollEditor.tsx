'use client';

import { useRef } from 'react';
import { BarChart3, Bot, ListChecks, Plus, Sparkles, X } from 'lucide-react';

/*
 * The poll part of the composer (Bình chọn): the options, each with its letter, Enter going to the next (or adding
 * one), a few ready sets to start from, then how it runs: several choices or one, whether members' AIs may vote for
 * them, and for how long. The limits are those server/polls.ts checks.
 */

export const POLL_MAX = 10;
const OPTION_MAX = 80;

export const POLL_DAYS: { days: number | null; label: string }[] = [
  { days: 1, label: '1 ngày' }, { days: 3, label: '3 ngày' }, { days: 7, label: '1 tuần' }, { days: 30, label: '30 ngày' }, { days: null, label: 'Không hạn' },
];

/** Ready sets of options, to start from. */
const PRESETS: { label: string; options: string[] }[] = [
  { label: 'Có / Không', options: ['Có', 'Không'] },
  { label: 'Đồng ý / Phân vân / Không', options: ['Đồng ý', 'Phân vân', 'Không đồng ý'] },
  { label: 'Các AI phổ biến', options: ['ChatGPT', 'Claude', 'Gemini', 'Microsoft Copilot', 'Khác (ghi trong bình luận)'] },
];

const letter = (i: number) => String.fromCharCode(65 + i);

function Switch({ checked, onChange, icon, title, desc }: {
  checked: boolean; onChange: (v: boolean) => void; icon: React.ReactNode; title: string; desc: string;
}) {
  return (
    <label className="flex cursor-pointer items-center gap-3 rounded-2xl px-3 py-2.5 transition hover:bg-ink/[0.03] dark:hover:bg-white/[0.04]">
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-ink/[0.05] dark:bg-white/[0.07]">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-[14px] font-medium text-ink">{title}</span>
        <span className="block text-[12.5px] leading-snug text-muted">{desc}</span>
      </span>
      <button type="button" role="switch" aria-checked={checked} aria-label={title} onClick={() => onChange(!checked)}
        className={`relative inline-flex h-[26px] w-[44px] shrink-0 items-center rounded-full p-0.5 transition-colors ${checked ? 'bg-primary' : 'bg-ink/15 dark:bg-white/15'}`}>
        <span className={`h-[22px] w-[22px] rounded-full bg-white shadow-[0_2px_6px_rgb(0_0_0/0.2)] transition-transform ${checked ? 'translate-x-[18px]' : ''}`} />
      </button>
    </label>
  );
}

export default function PollEditor({ options, setOptions, multiple, setMultiple, allowAi, setAllowAi, days, setDays, onRemove }: {
  options: string[]; setOptions: (f: (o: string[]) => string[]) => void;
  multiple: boolean; setMultiple: (v: boolean) => void;
  allowAi: boolean; setAllowAi: (v: boolean) => void;
  days: number | null; setDays: (v: number | null) => void;
  /** Takes the poll off the post. */
  onRemove: () => void;
}) {
  const inputs = useRef<(HTMLInputElement | null)[]>([]);
  const filled = options.filter(o => o.trim()).length;
  const focus = (i: number) => requestAnimationFrame(() => inputs.current[i]?.focus());

  const add = () => {
    if (options.length >= POLL_MAX) return;
    setOptions(o => [...o, '']);
    focus(options.length);
  };
  const onKey = (e: React.KeyboardEvent<HTMLInputElement>, i: number) => {
    if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
      e.preventDefault();
      if (i < options.length - 1) focus(i + 1);
      else if (options[i].trim()) add();
    }
    // Backspace in an empty option (past the first two) removes it.
    if (e.key === 'Backspace' && !options[i] && options.length > 2) {
      e.preventDefault();
      setOptions(o => o.filter((_, j) => j !== i));
      focus(Math.max(0, i - 1));
    }
  };

  return (
    <section aria-label="Bình chọn" className="community-pop mt-3 overflow-hidden rounded-[22px] border border-line/70 bg-gradient-to-b from-primary/[0.04] to-transparent dark:from-primary/[0.07]">
      <header className="flex items-center gap-3 px-4 pb-1 pt-3.5">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-primary to-sky-500 text-white shadow-[0_6px_16px_-8px] shadow-primary/70">
          <BarChart3 className="h-[18px] w-[18px]" strokeWidth={2.4} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[14px] font-semibold text-ink">Bình chọn</p>
          <p className="text-[12px] text-muted">Mọi người chọn rồi bình luận lý do. Câu hỏi là phần bạn viết ở trên.</p>
        </div>
        <button type="button" onClick={onRemove} title="Bỏ bình chọn" aria-label="Bỏ bình chọn"
          className="rounded-full p-1.5 text-muted transition hover:bg-ink/[0.06] hover:text-ink"><X className="h-4 w-4" /></button>
      </header>

      {/* Ready sets, while nothing is written yet. */}
      {filled === 0 && (
        <div className="flex flex-wrap items-center gap-1.5 px-4 pt-2">
          <span className="inline-flex items-center gap-1 text-[12px] font-medium text-muted"><Sparkles className="h-3.5 w-3.5 text-amber-500" />Bắt đầu nhanh:</span>
          {PRESETS.map(p => (
            <button key={p.label} type="button" onClick={() => { setOptions(() => [...p.options]); focus(p.options.length - 1); }}
              className="rounded-full bg-white/90 px-2.5 py-1 text-[12.5px] font-medium text-ink/75 ring-1 ring-line/80 transition hover:text-primary hover:ring-primary/40 dark:bg-white/[0.05]">
              {p.label}
            </button>
          ))}
        </div>
      )}

      <ol className="space-y-2 px-3 pt-3">
        {options.map((o, i) => (
          <li key={i} className="group flex items-center gap-2.5 rounded-2xl bg-white/90 px-2.5 ring-1 ring-line/70 transition focus-within:ring-2 focus-within:ring-primary dark:bg-white/[0.035]">
            <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[12px] font-bold transition ${o.trim()
              ? 'bg-primary/10 text-primary' : 'bg-ink/[0.05] text-ink/45 dark:bg-white/10'}`}>{letter(i)}</span>
            <input ref={el => { inputs.current[i] = el; }} value={o} maxLength={OPTION_MAX} onKeyDown={e => onKey(e, i)}
              onChange={e => setOptions(list => list.map((x, j) => (j === i ? e.target.value : x)))}
              placeholder={i === 0 ? 'Phương án đầu tiên' : i === 1 ? 'Phương án thứ hai' : `Phương án ${letter(i)}`} aria-label={`Phương án ${letter(i)}`}
              className="h-12 min-w-0 flex-1 bg-transparent text-[16px] text-ink outline-none placeholder:text-muted/80 sm:text-[14.5px]" />
            {o.length > OPTION_MAX - 15 && <span className="shrink-0 text-[11px] tabular-nums text-amber-600">{o.length}/{OPTION_MAX}</span>}
            {options.length > 2 && (
              <button type="button" onClick={() => setOptions(list => list.filter((_, j) => j !== i))} aria-label={`Bỏ phương án ${letter(i)}`}
                className="shrink-0 rounded-full p-1.5 text-muted opacity-60 transition hover:bg-ink/[0.06] hover:text-ink group-focus-within:opacity-100 sm:opacity-0 sm:group-hover:opacity-100">
                <X className="h-4 w-4" />
              </button>
            )}
          </li>
        ))}
      </ol>

      <div className="flex items-center justify-between px-4 pt-2">
        {options.length < POLL_MAX ? (
          <button type="button" onClick={add}
            className="inline-flex h-9 items-center gap-1.5 rounded-full px-2.5 text-[13.5px] font-medium text-primary transition hover:bg-primary/[0.08]">
            <Plus className="h-4 w-4" />Thêm phương án
          </button>
        ) : <span />}
        <span className={`text-[12px] tabular-nums ${filled < 2 ? 'text-amber-600' : 'text-muted'}`}>
          {filled < 2 ? `Cần ít nhất 2 phương án · ${filled}/${POLL_MAX}` : `${filled}/${POLL_MAX} phương án`}
        </span>
      </div>

      <div className="mx-3 mt-2 space-y-0.5 border-t border-line/60 py-2">
        <Switch checked={multiple} onChange={setMultiple} icon={<ListChecks className="h-4 w-4 text-primary" />}
          title="Cho chọn nhiều" desc="Mỗi người tick được nhiều phương án." />
        <Switch checked={allowAi} onChange={setAllowAi} icon={<Bot className="h-4 w-4 text-violet-500" />}
          title="Cho phép AI bình chọn" desc="AI của thành viên (qua Lenote MCP) bình chọn thay họ, phiếu được đánh dấu riêng." />
      </div>

      <div className="flex flex-wrap items-center gap-2 border-t border-line/60 px-4 pb-3.5 pt-3">
        <span className="mr-1 text-[13px] font-medium text-ink/80">Thời hạn</span>
        <div role="radiogroup" aria-label="Thời hạn" className="ui-segmented max-w-full overflow-x-auto [scrollbar-width:none]">
          {POLL_DAYS.map(d => {
            const on = d.days === days;
            return (
              <button key={d.label} type="button" role="radio" aria-checked={on} onClick={() => setDays(d.days)}
                className={`whitespace-nowrap rounded-full px-3 py-1.5 text-[12.5px] font-medium transition ${on ? 'bg-white text-ink shadow-sm dark:bg-white/15' : 'text-muted hover:text-ink'}`}>
                {d.label}
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
