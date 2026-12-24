'use client';

import React, { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { usePathname } from 'next/navigation';
import { MotionConfig, motion } from 'framer-motion';
import { ArrowUpRight, Check, Link2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { choiceKey, type AskQuestion, type WhenTest } from '@/lib/lenote-markdown';

/*
 * The interactive blocks of an article (see lib/lenote-markdown.ts): a choice, steps, a link card,
 * questions that decide which parts are shown, and columns.
 */

type SectionProps = { title: string; 'data-slug': string; children?: React.ReactNode };

function split(children: React.ReactNode) {
  const all = React.Children.toArray(children).filter((c): c is React.ReactElement<SectionProps> => React.isValidElement(c));
  return { lead: all.filter(c => !c.props['data-slug']), items: all.filter(c => c.props['data-slug']).map(c => c.props) };
}

/* ---------- the reader's choice, shared by every block with the same options ---------- */

const PARAM = 'chon';
const choices = new Map<string, string>();
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };

/** `slug` null: back to no choice. */
function choose(key: string, slug: string | null, remember: boolean) {
  if (remember) {
    try {
      if (slug) localStorage.setItem(`lenote-choice:${key}`, slug);
      else localStorage.removeItem(`lenote-choice:${key}`);
    } catch { /* private mode: only for this visit */ }
  }
  if ((choices.get(key) ?? null) === slug) return;
  if (slug) choices.set(key, slug);
  else choices.delete(key);
  listeners.forEach(fn => fn());
}

/** Take up what a link or an earlier visit says about this choice. */
function restore(key: string) {
  const options = key.split('|');
  // A shared link (?chon=codex, or ?chon=mac,da-quen) wins over what this reader picked before.
  const linked = new URLSearchParams(window.location.search).get(PARAM)?.split(',').find(s => options.includes(s));
  if (linked) { choose(key, linked, false); return; }
  if (choices.has(key)) return;
  let stored: string | null = null;
  try { stored = localStorage.getItem(`lenote-choice:${key}`); } catch { /* no storage */ }
  if (stored && options.includes(stored)) choose(key, stored, false);
}

/** What is chosen for each of `keys`, null while open. */
function useChoices(keys: string[]) {
  const now = useSyncExternalStore(subscribe, () => keys.map(k => choices.get(k) ?? '').join('\n'), () => keys.map(() => '').join('\n'));
  const values = now.split('\n');
  return (key: string) => values[keys.indexOf(key)] || null;
}

/** Blocks above `root` may change height with a choice: keep it where the reader is looking. */
function keepInPlace(root: HTMLElement | null, change: () => void, then?: () => void) {
  const before = root?.getBoundingClientRect().top;
  change();
  requestAnimationFrame(() => {
    const after = root?.getBoundingClientRect().top;
    if (before !== undefined && after !== undefined && Math.abs(after - before) > 1) window.scrollBy({ top: after - before, behavior: 'instant' });
    then?.();
  });
}

function useCopyLink(chosen: string) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    const url = new URL(window.location.href);
    url.searchParams.set(PARAM, chosen);
    url.hash = '';
    try {
      await navigator.clipboard.writeText(url.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch { /* clipboard refused */ }
  };
  return [copied, copy] as const;
}

function useChoice(slugs: string[]) {
  const key = choiceKey(slugs);
  const chosen = useSyncExternalStore(subscribe, () => choices.get(key) ?? null, () => null);
  useEffect(() => restore(key), [key]);
  return [chosen && slugs.includes(chosen) ? chosen : slugs[0], (slug: string) => choose(key, slug, true)] as const;
}

export function ChoiceTabs({ title, className, children }: { title?: string; className?: string; children?: React.ReactNode }) {
  const { lead, items } = split(children);
  const slugs = items.map(i => i['data-slug']);
  const [active, setActive] = useChoice(slugs);
  const id = useId();
  const pathname = usePathname();
  const root = useRef<HTMLDivElement>(null);
  const [copied, share] = useCopyLink(active);

  const pick = (slug: string, focus = false) => {
    keepInPlace(root.current, () => setActive(slug), () => {
      if (focus) document.getElementById(`${id}-tab-${slug}`)?.focus({ preventScroll: true });
    });
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    const i = slugs.indexOf(active), last = slugs.length - 1;
    const to = e.key === 'ArrowRight' ? (i === last ? 0 : i + 1) : e.key === 'ArrowLeft' ? (i === 0 ? last : i - 1)
      : e.key === 'Home' ? 0 : e.key === 'End' ? last : -1;
    if (to < 0) return;
    e.preventDefault();
    pick(slugs[to], true);
  };

  return (
    <div ref={root} className={cn('my-8', className)}>
      <div className="not-prose mb-3 flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <p id={`${id}-title`} className="lenote-title !my-0 text-base font-medium text-zinc-900 dark:text-slate-200">{title || 'Chọn một mục'}</p>
        <div role="tablist" aria-labelledby={`${id}-title`} onKeyDown={onKeyDown}
          className="flex max-w-full flex-wrap gap-0.5">
          {items.map(({ title: label, 'data-slug': slug }) => {
            const on = slug === active;
            return (
              <button key={slug} type="button" role="tab" id={`${id}-tab-${slug}`} aria-controls={`${id}-panel-${slug}`} aria-selected={on}
                tabIndex={on ? 0 : -1} onClick={() => pick(slug)}
                className={cn('relative min-h-8 rounded-[7px] px-3 py-1 text-sm font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-primary', on
                  ? 'text-primary dark:text-white'
                  : 'text-zinc-600 hover:text-zinc-900 dark:text-slate-400 dark:hover:text-slate-200')}>
                {/* One tint that slides to the option picked. */}
                {on && (
                  <MotionConfig reducedMotion="user">
                    <motion.span aria-hidden layoutId={`${id}-tile`} transition={{ type: 'spring', stiffness: 500, damping: 40 }}
                      className="absolute inset-0 rounded-[7px] bg-primary/10 dark:bg-primary/25" />
                  </MotionConfig>
                )}
                <span className="relative">{label}</span>
              </button>
            );
          })}
        </div>
        {pathname?.startsWith('/article/') && (
          <button type="button" onClick={share} title="Chép link mở sẵn lựa chọn này" aria-label="Chép link mở sẵn lựa chọn này"
            className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-zinc-400 transition-colors hover:bg-primary/10 hover:text-primary">
            {copied ? <Check className="h-4 w-4 text-emerald-500" /> : <Link2 className="h-4 w-4" />}
          </button>
        )}
      </div>
      <div>
        {lead}
        {/* Every option stays in the page, hidden: search engines read it, and highlights keep their place. */}
        {items.map(({ 'data-slug': slug, children: body }) => (
          <div key={slug} role="tabpanel" id={`${id}-panel-${slug}`} aria-labelledby={`${id}-tab-${slug}`} hidden={slug !== active}
            className="lenote-section-body [&>*:first-child]:mt-0 [&>*:last-child]:mb-0">
            {body}
          </div>
        ))}
      </div>
    </div>
  );
}

/** Show `target` when a choice keeps it hidden: another option is open, or the reader's answers put it away. */
export function revealInTabs(target: Element) {
  for (let part = target.closest('[data-test][hidden]'); part; part = part.parentElement?.closest('[data-test][hidden]') ?? null) {
    for (const group of parse<WhenTest>(part.getAttribute('data-test'), [])) {
      if (!group.some(t => (choices.get(t.key) ?? t.slug) === t.slug)) choose(group[0].key, group[0].slug, false);
    }
  }
  for (let panel = target.closest('[role="tabpanel"][hidden]'); panel; panel = panel.parentElement?.closest('[role="tabpanel"][hidden]') ?? null) {
    document.getElementById(panel.getAttribute('aria-labelledby') ?? '')?.click();
  }
}

/* ---------- questions that fit the article to its reader ---------- */

function parse<T>(json: string | null | undefined, fallback: T): T {
  try { return json ? JSON.parse(json) as T : fallback; } catch { return fallback; }
}

const holds = (test: WhenTest, chosen: (key: string) => string | null) =>
  test.every(group => group.some(t => (chosen(t.key) ?? t.slug) === t.slug));

/** The questions. Nothing is hidden before the reader answers; pressing an answer again takes it back. */
export function Ask({ title, questions: raw, tests: rawTests, className, children }: { title?: string; questions?: string; tests?: string; className?: string; children?: React.ReactNode }) {
  const questions = useMemo(() => parse<AskQuestion[]>(raw, []), [raw]);
  const tests = useMemo(() => parse<WhenTest[]>(rawTests, []), [rawTests]);
  const keys = useMemo(() => [...new Set([...questions.map(q => q.key), ...tests.flat(2).map(t => t.key)])], [questions, tests]);
  const chosen = useChoices(keys);
  useEffect(() => questions.forEach(q => restore(q.key)), [questions]);
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const answers = questions.some(q => chosen(q.key));
  const hidden = tests.filter(t => !holds(t, chosen)).length;
  const pick = (key: string, slug: string | null) => keepInPlace(root.current, () => choose(key, slug, true));

  return (
    <div ref={root} className={cn('not-prose my-8', className)}>
      {title && <p className="lenote-title !mb-3 !mt-0 text-lg font-medium text-zinc-900 sm:text-xl dark:text-slate-200">{title}</p>}
      {children && <div className="lenote-section-body mb-4">{children}</div>}
      <div className="space-y-4 sm:space-y-2.5">
        {questions.map((q, i) => (
          <div key={q.key + i} role="group" aria-labelledby={`${id}-${i}`}
            className="sm:flex sm:flex-wrap sm:items-center sm:gap-x-3 sm:gap-y-1.5">
            <p id={`${id}-${i}`} className="lenote-title !mb-1.5 !mt-0 text-base font-medium text-zinc-900 sm:!mb-0 dark:text-slate-200">{q.title || 'Bạn chọn mục nào?'}</p>
            <div className="flex flex-wrap gap-1.5 sm:gap-2">
              {q.options.map(o => {
                const on = chosen(q.key) === o.slug;
                return (
                  <button key={o.slug} type="button" aria-pressed={on} title={on ? 'Bấm lần nữa để bỏ chọn' : undefined} onClick={() => pick(q.key, on ? null : o.slug)}
                    className={cn('inline-flex min-h-8 items-center rounded-[7px] border px-3 py-1 text-left text-sm font-medium outline-none transition-[color,background-color,border-color,transform] focus-visible:ring-2 focus-visible:ring-primary active:scale-[0.98]', on
                      ? 'border-primary bg-primary text-white dark:text-[#04223f]'
                      : 'border-zinc-300 text-zinc-700 hover:border-primary hover:text-primary dark:border-white/20 dark:text-slate-300 dark:hover:border-primary/60')}>
                    {o.label}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
      {/* Seen on the page itself; said aloud for those who cannot see it change. */}
      <span role="status" className="sr-only">{answers && hidden ? `Bài đã đổi theo bạn, ẩn ${hidden} phần.` : ''}</span>
    </div>
  );
}

/** A part for some readers. Open questions show it with a label; the right answer makes it plain text of the article. */
export function When({ title, test: raw, className, children }: { title?: string; test?: string; className?: string; children?: React.ReactNode }) {
  const test = useMemo(() => parse<WhenTest>(raw, []), [raw]);
  const keys = useMemo(() => [...new Set(test.flat().map(t => t.key))], [test]);
  const chosen = useChoices(keys);
  const settled = test.length > 0 && test.every(group => group.some(t => chosen(t.key) === t.slug));
  return (
    // Hidden, not removed: search engines read it, and highlights keep their place.
    <div data-test={raw} hidden={!holds(test, chosen)} className={cn('lenote-when', settled && 'is-settled', className)}>
      {!settled && <p className="lenote-title lenote-when-label">Dành cho: {title}</p>}
      <div className="lenote-when-body">{children}</div>
    </div>
  );
}

export function Steps({ title, className, children }: { title?: string; className?: string; children?: React.ReactNode }) {
  const { lead, items } = split(children);
  return (
    <div className={cn('my-10', className)}>
      {title && <p className="lenote-title !mb-4 !mt-0 text-xl font-medium text-zinc-900 dark:text-slate-200">{title}</p>}
      {lead}
      <div role="list">
        {items.map(({ title: label, 'data-slug': slug, children: body }, i) => (
          <div key={slug} role="listitem" className="group/step relative pb-6 pl-10 last:pb-0 sm:pl-12">
            <span aria-hidden className="absolute bottom-0 left-4 top-10 w-0.5 -translate-x-1/2 rounded-full bg-primary/20 group-last/step:hidden" />
            <span aria-hidden className="absolute left-0 top-0 grid h-8 w-8 place-items-center rounded-full bg-primary text-sm font-semibold tabular-nums text-white dark:text-[#04223f]">{i + 1}</span>
            <p data-annotation-target className="lenote-title !mb-2 !mt-0 pt-0.5 leading-snug text-lg font-medium text-zinc-900 sm:text-xl dark:text-slate-200">
              <span className="sr-only">Bước {i + 1}: </span>{label}
            </p>
            <div className="lenote-section-body [&>*:first-child]:mt-0 [&>*:last-child]:mb-0">{body}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ---------- side by side ---------- */

type Photo = { src: string; alt: string };
const PHOTO_COLS: Record<string, string> = { 2: '', 3: 'sm:grid-cols-3', 4: 'sm:grid-cols-4' };
const TEXT_COLS: Record<string, string> = { 2: 'sm:grid-cols-2', 3: 'sm:grid-cols-3', 4: 'sm:grid-cols-2 lg:grid-cols-4' };

/** Images in equal cells, two in a row on a phone. "![Tên|Mô tả]" writes the description under its image. */
export function Photos({ photos: raw, count = '2', className, onOpen }: { photos?: string; count?: string; className?: string; onOpen: (images: Photo[], index: number) => void }) {
  const photos = useMemo(() => parse<Photo[]>(raw, []), [raw]);
  // Two in a row: the last of an odd number takes the whole row. Wider grids only do so on a phone.
  const wide = photos.length % 2 ? cn('last:col-span-2 [&:last-child_img]:aspect-[8/3]', count !== '2' && 'sm:last:col-span-1 sm:[&:last-child_img]:aspect-[4/3]') : '';
  return (
    <div className={cn('not-prose my-8 grid grid-cols-2 gap-2 sm:gap-3', PHOTO_COLS[count], className)}>
      {photos.map((p, i) => {
        const [name, note] = p.alt.split('|').map(t => t.trim());
        const caption = note && !/^(width=)?\d+(px|%)?$/.test(note) ? note : '';
        return (
          <figure key={i} className={cn('!m-0 min-w-0', wide)}>
            <button type="button" onClick={() => onOpen(photos, i)} aria-label={`Xem ảnh${name ? `: ${name}` : ''}`}
              className="group/photo block w-full cursor-zoom-in overflow-hidden rounded-xl bg-zinc-100 outline-none focus-visible:ring-2 focus-visible:ring-primary dark:bg-white/5">
              {/* eslint-disable-next-line @next/next/no-img-element -- an author's image, any size */}
              <img src={p.src} alt={name} loading="lazy" className="!m-0 aspect-[4/3] w-full object-cover transition-transform duration-500 group-hover/photo:scale-[1.04]" />
            </button>
            {caption && <figcaption className="mt-1.5 text-center text-[13px] leading-snug text-zinc-500 dark:text-slate-400">{caption}</figcaption>}
          </figure>
        );
      })}
    </div>
  );
}

/** Text, images, code… in columns; one under the other on a phone. */
export function Columns({ count = '2', className, children }: { count?: string; className?: string; children?: React.ReactNode }) {
  return <div className={cn('my-8 grid grid-cols-1 gap-x-6 gap-y-4', TEXT_COLS[count], className)}>{children}</div>;
}

export function LinkCardView({ href = '', title, src, description, className }: { href?: string; title?: string; src?: string; description?: string; className?: string }) {
  const [broken, setBroken] = useState(false);
  const external = /^https?:/i.test(href);
  let host = '';
  try { host = external ? new URL(href).hostname.replace(/^www\./, '') : 'Lenote'; } catch { host = href; }
  return (
    <a href={href} target={external ? '_blank' : undefined} rel={external ? 'noopener noreferrer' : undefined}
      className={cn('not-prose group/card my-8 flex flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white no-underline transition-colors hover:border-primary/50 sm:flex-row dark:border-white/10 dark:bg-white/[0.03] dark:hover:border-primary/60', className)}>
      {src && !broken && (
        <span className="block aspect-[1.91/1] shrink-0 overflow-hidden bg-zinc-100 sm:aspect-auto sm:min-h-[8.4rem] sm:w-64 dark:bg-white/5">
          {/* eslint-disable-next-line @next/next/no-img-element -- any website's image */}
          <img src={src} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setBroken(true)} className="!m-0 h-full w-full object-cover" />
        </span>
      )}
      <span className="flex min-w-0 flex-1 flex-col justify-center gap-1.5 px-5 py-4">
        <span className="line-clamp-2 text-base font-medium leading-snug text-zinc-900 transition-colors group-hover/card:text-primary dark:text-slate-200">{title}</span>
        {description && <span className="line-clamp-2 text-sm leading-relaxed text-zinc-500 dark:text-slate-400">{description}</span>}
        <span className="flex items-center gap-1 text-[13px] font-medium text-primary">
          <span className="truncate">{host}</span>
          <ArrowUpRight className="h-3.5 w-3.5 shrink-0 transition-transform group-hover/card:-translate-y-0.5 group-hover/card:translate-x-0.5" />
        </span>
      </span>
    </a>
  );
}
