'use client';

import { useMemo, useState } from 'react';
import { Check, ChevronDown, Copy, ExternalLink, RotateCcw } from 'lucide-react';
import { fillPrompt, promptFields, promptParts } from '../lib/variables';
import { countPromptCopyAction } from '../actions/copy';

/*
 * The working part of a prompt page: a field for each {{variable}} (a list to pick from when the prompt gives choices),
 * the prompt with the values filled in, and buttons to copy it or open it in an AI assistant. Values stay in the browser.
 */

const ASSISTANTS = [
  { name: 'Claude', url: (q: string) => `https://claude.ai/new?q=${encodeURIComponent(q)}` },
  { name: 'ChatGPT', url: (q: string) => `https://chatgpt.com/?q=${encodeURIComponent(q)}` },
];

const INPUT = 'block w-full rounded-2xl border border-line bg-white/80 px-4 py-2.5 text-[15px] text-ink outline-none transition placeholder:text-muted/70 focus:border-primary focus:ring-[3px] focus:ring-primary/20 dark:bg-white/[0.04]';

function StepTitle({ n, children, aside }: { n: number; children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="flex items-center gap-2.5 text-[15px] font-semibold text-ink">
        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary text-xs font-bold text-white tabular-nums">{n}</span>
        {children}
      </h2>
      {aside}
    </div>
  );
}

export default function PromptRunner({ promptId, body }: { promptId: string; body: string }) {
  const fields = useMemo(() => promptFields(body), [body]);
  const parts = useMemo(() => promptParts(body), [body]);
  const [values, setValues] = useState<Record<string, string>>({});
  const [copied, setCopied] = useState(false);
  const filled = fillPrompt(body, values);
  const done = fields.filter(f => values[f.name]?.trim()).length;
  const fieldId = (name: string) => `pf-${fields.findIndex(f => f.name === name)}`;
  const set = (name: string, v: string) => setValues(s => ({ ...s, [name]: v }));

  const count = () => { void countPromptCopyAction(promptId); };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(filled);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
      count();
    } catch { /* clipboard blocked: the text is still selectable below */ }
  };

  return (
    <div className="overflow-hidden rounded-[28px] border border-line bg-white/60 shadow-[0_24px_60px_-32px_rgb(15_23_42/0.25)] backdrop-blur dark:bg-white/[0.03]">
      {fields.length > 0 && (
        <section className="border-b border-line p-5 md:p-7">
          <StepTitle n={1} aside={
            <span className="flex items-center gap-3">
              <span className="text-xs text-muted tabular-nums">Đã điền {done}/{fields.length}</span>
              <span className="h-1.5 w-20 overflow-hidden rounded-full bg-ink/[0.08] dark:bg-white/10">
                <span className="block h-full rounded-full bg-primary transition-all duration-300" style={{ width: `${(done / fields.length) * 100}%` }} />
              </span>
              {done > 0 && (
                <button type="button" onClick={() => setValues({})} className="inline-flex items-center gap-1 text-xs text-muted hover:text-primary">
                  <RotateCcw size={12} />Xoá
                </button>
              )}
            </span>
          }>Điền thông tin của bạn</StepTitle>
          <p className="mt-1.5 pl-[34px] text-sm text-muted">Chỉ nằm trên máy bạn, Lenote không lưu lại.</p>
          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            {fields.map((f, i) => (
              <label key={f.name} className="block">
                <span className="mb-1.5 flex items-center gap-1.5 text-sm font-medium text-ink">
                  {values[f.name]?.trim()
                    ? <Check size={14} className="text-emerald-500" strokeWidth={3} />
                    : <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />}
                  {f.name}
                </span>
                {f.options ? (
                  <span className="relative block">
                    <select id={`pf-${i}`} value={values[f.name] ?? ''} onChange={e => set(f.name, e.target.value)}
                      className={`${INPUT} appearance-none pr-10 ${values[f.name] ? '' : 'text-muted'}`}>
                      <option value="">{f.hint ?? 'Chọn một'}</option>
                      {f.options.map(o => <option key={o} value={o}>{o}</option>)}
                    </select>
                    <ChevronDown size={16} className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-muted" />
                  </span>
                ) : (
                  <textarea id={`pf-${i}`} rows={1} value={values[f.name] ?? ''} placeholder={f.hint ?? f.name}
                    onChange={e => set(f.name, e.target.value)}
                    className={`${INPUT} field-sizing-content min-h-11 resize-y`} />
                )}
              </label>
            ))}
          </div>
        </section>
      )}

      <section className="p-5 md:p-7">
        <StepTitle n={fields.length > 0 ? 2 : 1} aside={
          fields.length > done && <span className="text-xs text-amber-700 dark:text-amber-300">Còn {fields.length - done} chỗ trống</span>
        }>{fields.length > 0 ? 'Copy prompt đã điền' : 'Copy prompt'}</StepTitle>
        <pre className="mt-4 max-h-[30rem] overflow-auto whitespace-pre-wrap break-words rounded-2xl border border-line/70 bg-ink/[0.025] p-4 font-sans text-[15px] leading-relaxed text-ink md:p-5 dark:bg-black/20">
          {parts.map((p, i) => {
            if (!p.variable) return <span key={i}>{p.text}</span>;
            const v = values[p.variable]?.trim();
            return (
              <button key={i} type="button" onClick={() => document.getElementById(fieldId(p.variable!))?.focus()}
                title={v ? `Sửa “${p.variable}”` : `Điền “${p.variable}”`}
                className={`rounded-md px-1 py-px text-left transition ${v
                  ? 'bg-primary/10 text-primary hover:bg-primary/15'
                  : 'bg-amber-400/20 text-amber-800 ring-1 ring-inset ring-amber-400/40 hover:bg-amber-400/30 dark:text-amber-200'}`}>
                {v || `[${p.variable}]`}
              </button>
            );
          })}
        </pre>
        <div className="mt-5 flex flex-wrap items-center gap-2.5">
          <button type="button" onClick={copy} className="ui-pill ui-pill-primary inline-flex items-center gap-2">
            {copied ? <Check size={16} /> : <Copy size={16} />}{copied ? 'Đã copy' : 'Copy prompt'}
          </button>
          {ASSISTANTS.map(a => (
            <a key={a.name} href={a.url(filled)} target="_blank" rel="noopener noreferrer" onClick={count}
              className="ui-pill ui-pill-glass inline-flex items-center gap-2">
              Mở trong {a.name}<ExternalLink size={14} />
            </a>
          ))}
        </div>
      </section>
    </div>
  );
}
