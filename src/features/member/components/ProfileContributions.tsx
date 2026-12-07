'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import type { ArticleStatus } from '@prisma/client';
import { ArrowUpRight, BookOpen, Heart, Search, Sparkles, X } from 'lucide-react';
import EmptyState from '@/components/shared/EmptyState';
import GlossaryTermCard from './GlossaryTermCard';
import PromptCard from '@/features/tools/prompts/components/PromptCard';
import MyPromptCard, { MY_STATUS } from '@/features/tools/prompts/components/MyPromptCard';
import type { PromptSummary } from '@/features/tools/prompts/server/queries';
import type { PromptRow } from '@/features/tools/prompts/actions/manage';
import type { ContributedTerm } from '../server/contributions';

/*
 * The profile's "Đóng góp" tab: the prompts and glossary terms a member contributed.
 * Visitors see the published ones as cards; the owner sees all of theirs with where each stands in review.
 */

/** Lowercase, without Vietnamese accents, so "bao cao" finds "Báo cáo". */
const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase();
const matches = (q: string, ...texts: (string | null | undefined)[]) => texts.some(t => t && fold(t).includes(q));

/** The owner's status filter, what needs fixing first. */
const STATUS_TABS: ('all' | ArticleStatus)[] = ['all', 'REJECTED', 'PENDING', 'PUBLISHED', 'DRAFT'];

/** One of the owner's own terms: its review status, and a link once it is published. */
function OwnerTermCard({ term: t }: { term: ContributedTerm }) {
  const st = MY_STATUS[t.status];
  const live = t.status === 'PUBLISHED';
  return (
    <li className={`group relative flex flex-col rounded-3xl border bg-white/70 p-5 transition dark:bg-white/[0.03] ${
      t.status === 'REJECTED' ? 'border-rose-200 dark:border-rose-500/25' : 'border-line'} ${live ? 'hover:-translate-y-0.5 hover:shadow-[0_20px_44px_-28px_rgb(15_23_42/0.35)]' : ''}`}>
      {live && <Link href={`/glossary/${t.slug}`} className="absolute inset-0 z-[1] rounded-[inherit]" aria-label={t.term} />}
      <span className={`inline-flex w-fit items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${st.pill}`}>
        <span className={`h-1.5 w-1.5 rounded-full ${st.dot} ${t.status === 'PENDING' ? 'animate-pulse' : ''}`} />{st.label}
      </span>
      <h3 className={`mt-4 line-clamp-2 text-[17px] font-semibold leading-tight tracking-tight text-ink ${live ? 'group-hover:text-primary' : ''}`}>{t.term}</h3>
      <p className="mt-1.5 line-clamp-2 text-sm leading-snug text-muted">{t.shortDef}</p>
      <div className="min-h-4 flex-1" />
      <div className="flex items-center justify-between gap-3 border-t border-line/60 pt-3.5 text-xs text-muted">
        {t.topic ? (
          <span className="inline-flex items-center gap-1.5">
            <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: t.topic.color ?? '#64748b' }} />{t.topic.label}
          </span>
        ) : <span />}
        {live ? (
          <span className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1 tabular-nums" title="Lượt thích"><Heart className="h-3.5 w-3.5" />{t._count.likes}</span>
            <span className="inline-flex items-center gap-0.5 font-medium text-primary">Xem<ArrowUpRight className="h-3.5 w-3.5" /></span>
          </span>
        ) : t.status === 'PENDING' ? <span>Đang chờ admin duyệt</span> : null}
      </div>
    </li>
  );
}

type Kind = 'prompts' | 'terms';

type Props =
  | { owner: true; name: string; prompts: PromptRow[]; terms: ContributedTerm[] }
  | { owner?: false; name: string; prompts: PromptSummary[]; terms: ContributedTerm[] };

export default function ProfileContributions(props: Props) {
  const { name } = props;
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState<Kind>(props.prompts.length || !props.terms.length ? 'prompts' : 'terms');
  const [status, setStatus] = useState<'all' | ArticleStatus>('all');
  const q = fold(query.trim());
  const searched = useMemo(() => ({
    prompts: !q ? props.prompts : props.prompts.filter(p => matches(q, p.title, p.description, p.topic?.label, ...p.tags.map(t => t.tag.name))),
    terms: !q ? props.terms : props.terms.filter(t => matches(q, t.term, t.shortDef, t.topic?.label)),
  }), [props.prompts, props.terms, q]);
  // Only the owner filters by status: visitors see published ones alone.
  const byStatus = <T extends { status: ArticleStatus }>(list: T[]) => (status === 'all' ? list : list.filter(x => x.status === status));
  const prompts = byStatus(searched.prompts as { status: ArticleStatus }[]) as typeof props.prompts;
  const terms = byStatus(searched.terms);
  const total = props.prompts.length + props.terms.length;

  if (!total) {
    return props.owner ? (
      <EmptyState art="articles" title="Bạn chưa đóng góp gì" description="Chia sẻ prompt bạn hay dùng hoặc đề xuất một thuật ngữ: chúng sẽ hiện ở đây, kèm tên bạn."
        action={<div className="flex flex-wrap justify-center gap-4 text-[15px]">
          <Link href="/tools/prompts/new" className="ui-link">Đóng góp prompt ›</Link>
          <Link href="/glossary" className="ui-link">Đề xuất thuật ngữ ›</Link>
        </div>} />
    ) : (
      <EmptyState art="articles" title="Chưa có đóng góp nào" description={`${name} chưa đóng góp prompt hay thuật ngữ nào.`} />
    );
  }

  // Visitors only get a tab for what the member has; the owner always gets both, to contribute from here.
  const kinds = (['prompts', 'terms'] as const).filter(k => props.owner || props[k].length > 0);
  const view: Kind = kinds.includes(kind) ? kind : kinds[0];
  const count = { prompts: searched.prompts.length, terms: searched.terms.length };
  const searching = !!q || status !== 'all';
  const clearFilters = () => { setQuery(''); setStatus('all'); };
  const statusCounts = props.owner ? (searched[view] as { status: ArticleStatus }[]).reduce<Record<string, number>>((m, x) => ({ ...m, [x.status]: (m[x.status] ?? 0) + 1 }), {}) : {};

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        {kinds.length > 1 && (
          <div role="tablist" aria-label="Loại đóng góp" className="ui-segmented ui-segmented-sm shrink-0">
            {kinds.map(k => {
              const Icon = k === 'prompts' ? Sparkles : BookOpen;
              return (
                <button key={k} type="button" role="tab" aria-selected={view === k} onClick={() => { setKind(k); setStatus('all'); }}>
                  <Icon className="h-4 w-4" /> {k === 'prompts' ? 'Prompt' : 'Thuật ngữ'} <span className="tabular-nums text-muted">{count[k]}</span>
                </button>
              );
            })}
          </div>
        )}
        <label className="flex h-10 min-w-0 flex-1 items-center gap-2.5 rounded-full border border-zinc-200 bg-white/70 px-4 transition focus-within:border-primary focus-within:ring-[3px] focus-within:ring-primary/20 sm:max-w-xs dark:border-white/10 dark:bg-white/[0.04]">
          <Search className="h-4 w-4 shrink-0 text-muted" />
          <input type="search" value={query} onChange={e => setQuery(e.target.value)}
            placeholder={view === 'prompts' ? 'Tìm prompt, tag' : 'Tìm thuật ngữ'} aria-label="Tìm trong đóng góp"
            className="min-w-0 flex-1 bg-transparent text-[15px] text-ink outline-none placeholder:text-muted [&::-webkit-search-cancel-button]:hidden" />
          {query && (
            <button type="button" onClick={() => setQuery('')} aria-label="Xoá tìm kiếm" className="rounded-full p-0.5 text-muted hover:text-ink"><X className="h-4 w-4" /></button>
          )}
        </label>
        {props.owner && (
          <Link href={view === 'prompts' ? '/tools/prompts/new' : '/glossary'} className="text-sm text-primary hover:underline sm:ml-auto">
            {view === 'prompts' ? 'Đóng góp prompt' : 'Đề xuất thuật ngữ'}
          </Link>
        )}
      </div>

      {props.owner && Object.keys(statusCounts).length > 1 && (
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Lọc theo trạng thái">
          {STATUS_TABS.map(s => {
            const n = s === 'all' ? count[view] : statusCounts[s] ?? 0;
            if (s !== 'all' && !n) return null;
            const on = status === s;
            return (
              <button key={s} type="button" onClick={() => setStatus(s)} aria-pressed={on}
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] font-medium transition ${
                  on ? 'bg-ink text-white dark:bg-white dark:text-zinc-900' : 'bg-ink/[0.05] text-ink/75 hover:bg-ink/[0.08] dark:bg-white/[0.06] dark:text-slate-300'}`}>
                {s !== 'all' && <span className={`h-1.5 w-1.5 rounded-full ${MY_STATUS[s].dot}`} />}
                {s === 'all' ? 'Tất cả' : MY_STATUS[s].label}
                <span className="tabular-nums opacity-60">{n}</span>
              </button>
            );
          })}
          {view === 'prompts' && <Link href="/tools/prompts/mine" className="ml-auto text-[13px] text-muted hover:text-primary">Quản lý ở Prompt của tôi ›</Link>}
        </div>
      )}

      {view === 'prompts' ? (
        prompts.length === 0 ? (
          searching
            ? <EmptyState art="search" title="Không tìm thấy prompt" description={q ? `Không có prompt nào khớp “${query.trim()}”.` : 'Không có prompt nào ở mục này.'}
                action={<button type="button" onClick={clearFilters} className="ui-link text-[15px]">Xoá bộ lọc ›</button>} />
            : <EmptyState art="articles" title="Bạn chưa đóng góp prompt nào" description="Có prompt nào bạn hay dùng? Chia sẻ để mọi người cùng dùng."
                action={<Link href="/tools/prompts/new" className="ui-link text-[15px]">Đóng góp prompt ›</Link>} />
        ) : props.owner ? (
          <ul className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {(prompts as PromptRow[]).map(p => <MyPromptCard key={p.id} prompt={p} />)}
          </ul>
        ) : (
          <ul className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
            {(prompts as PromptSummary[]).map(p => <PromptCard key={p.id} prompt={p} hideAuthor />)}
          </ul>
        )
      ) : terms.length === 0 ? (
        searching
          ? <EmptyState art="search" title="Không tìm thấy thuật ngữ" description={q ? `Không có thuật ngữ nào khớp “${query.trim()}”.` : 'Không có thuật ngữ nào ở mục này.'}
              action={<button type="button" onClick={clearFilters} className="ui-link text-[15px]">Xoá bộ lọc ›</button>} />
          : <EmptyState art="articles" title="Bạn chưa đề xuất thuật ngữ nào" description="Gặp một thuật ngữ chưa có trên Lenote? Đề xuất để mọi người cùng tra."
              action={<Link href="/glossary" className="ui-link text-[15px]">Đề xuất thuật ngữ ›</Link>} />
      ) : props.owner ? (
        <ul className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {terms.map(t => <OwnerTermCard key={t.id} term={t} />)}
        </ul>
      ) : (
        <ul className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
          {terms.map((t, i) => <GlossaryTermCard key={t.id} term={t} index={i} />)}
        </ul>
      )}
    </div>
  );
}
