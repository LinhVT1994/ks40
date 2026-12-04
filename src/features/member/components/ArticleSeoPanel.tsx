'use client';

import { useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, Circle, KeyRound, Lock, Search, Share2, SlidersHorizontal } from 'lucide-react';
import type { ArticleSeoFields } from '@/features/member/actions/write';
import { keywordCheck, seoCheck, seoScore, SEO } from '@/features/mcp/lib/seo';

/** The article values SEO falls back to, and that the checks read. */
export type SeoArticle = { title: string; slug: string; summary: string; content: string; tags: string[]; cover?: string; thumbnail?: string };

export const seoInputCls = 'w-full rounded-xl border border-black/[0.08] bg-zinc-50/70 px-3.5 py-2.5 text-[0.9375rem] text-zinc-900 outline-none transition placeholder:text-zinc-400 focus:border-[var(--color-primary)] focus:bg-white focus:ring-4 focus:ring-[var(--color-primary)]/10 disabled:cursor-not-allowed dark:border-white/10 dark:bg-white/[0.04] dark:text-white dark:focus:bg-white/[0.06]';

/** A titled white card, the unit the SEO form is built from. */
export function SeoCard({ icon, title, aside, children, className = '' }: { icon?: React.ReactNode; title: string; aside?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={`rounded-2xl border border-black/[0.06] bg-white p-5 shadow-[0_1px_2px_rgb(0_0_0/0.04)] dark:border-white/10 dark:bg-white/[0.04] ${className}`}>
      <header className="mb-4 flex items-center justify-between gap-3">
        <h3 className="flex items-center gap-2 text-[0.9375rem] font-semibold tracking-tight text-zinc-900 dark:text-white">
          {icon && <span className="text-[var(--color-primary)]">{icon}</span>}{title}
        </h3>
        {aside}
      </header>
      {children}
    </section>
  );
}

/** Label, control and hint, with an optional counter on the right of the label. */
export function SeoField({ label, counter, hint, children }: { label: string; counter?: React.ReactNode; hint?: React.ReactNode; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 flex items-center justify-between gap-3 text-[13px] font-medium text-zinc-700 dark:text-slate-200">{label}{counter}</span>
      {children}
      {hint && <span className="mt-1.5 block text-xs leading-relaxed text-zinc-500">{hint}</span>}
    </label>
  );
}

function Counter({ n, min, max }: { n: number; min: number; max: number }) {
  const tone = n === 0 ? 'bg-zinc-100 text-zinc-500 dark:bg-white/10' : n < min ? 'bg-amber-500/10 text-amber-700 dark:text-amber-300' : n > max ? 'bg-rose-500/10 text-rose-600' : 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300';
  return <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium tabular-nums ${tone}`}>{n}/{max}</span>;
}

const NETWORKS = [
  { id: 'facebook', label: 'Facebook' },
  { id: 'x', label: 'X' },
  { id: 'linkedin', label: 'LinkedIn' },
  { id: 'zalo', label: 'Zalo' },
] as const;
type Network = (typeof NETWORKS)[number]['id'];

function ShareImage({ src, className = '' }: { src: string; className?: string }) {
  return (
    <div className={`aspect-[1200/630] bg-zinc-100 dark:bg-white/5 ${className}`}>
      {/* eslint-disable-next-line @next/next/no-img-element -- arbitrary external URL typed by the author */}
      {src ? <img src={src} alt="" className="h-full w-full object-cover" /> : <div className="flex h-full items-center justify-center text-xs text-zinc-400">Ảnh tạo tự động từ tiêu đề</div>}
    </div>
  );
}

/** Roughly how each network lays out the link card (og:/twitter: tags), so the author can judge crop and wording. */
function SharePreview({ net, image, title, desc }: { net: Network; image: string; title: string; desc: string }) {
  if (net === 'x') return (
    <div>
      <div className="relative overflow-hidden rounded-2xl border border-black/[0.08] dark:border-white/10">
        <ShareImage src={image} />
        <span className="absolute bottom-2 left-2 max-w-[85%] truncate rounded bg-black/60 px-1.5 py-0.5 text-xs text-white">{title}</span>
      </div>
      <p className="mt-1 text-xs text-zinc-500">Từ lenote.dev</p>
    </div>
  );
  if (net === 'linkedin') return (
    <div className="overflow-hidden rounded-lg border border-black/[0.08] dark:border-white/10">
      <ShareImage src={image} />
      <div className="bg-white px-3 py-2.5 dark:bg-white/[0.03]">
        <p className="line-clamp-2 text-sm font-semibold text-zinc-900 dark:text-white">{title}</p>
        <p className="mt-0.5 text-xs text-zinc-500">lenote.dev</p>
      </div>
    </div>
  );
  if (net === 'zalo') return (
    <div className="overflow-hidden rounded-xl border border-black/[0.06] bg-white dark:border-white/10 dark:bg-white/[0.03]">
      <ShareImage src={image} />
      <div className="px-3 py-2.5">
        <p className="line-clamp-2 text-sm font-semibold text-zinc-900 dark:text-white">{title}</p>
        {desc && <p className="mt-0.5 line-clamp-2 text-xs text-zinc-500">{desc}</p>}
        <p className="mt-1.5 text-[11px] text-[#0068ff]">lenote.dev</p>
      </div>
    </div>
  );
  return (
    <div className="overflow-hidden rounded-lg border border-black/[0.08] dark:border-white/10">
      <ShareImage src={image} />
      <div className="bg-[#f0f2f5] px-3 py-2.5 dark:bg-white/[0.05]">
        <p className="text-[11px] uppercase text-zinc-500">lenote.dev</p>
        <p className="mt-0.5 line-clamp-2 text-[15px] font-semibold leading-snug text-zinc-900 dark:text-white">{title}</p>
        {desc && <p className="line-clamp-1 text-[13px] text-zinc-500">{desc}</p>}
      </div>
    </div>
  );
}

const GRADE = {
  good: { label: 'Tốt', ring: '#10b981', chip: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300', Icon: CheckCircle2 },
  fair: { label: 'Khá', ring: '#f59e0b', chip: 'bg-amber-500/10 text-amber-700 dark:text-amber-300', Icon: AlertCircle },
  poor: { label: 'Cần cải thiện', ring: '#f43f5e', chip: 'bg-rose-500/10 text-rose-600', Icon: AlertCircle },
} as const;

/** The 0–100 score as a ring, with its grade and where the points come from. */
function ScoreCard({ score, base, keywordPassed, keywordTotal, grade, hasKeyword }: ReturnType<typeof seoScore> & { hasKeyword: boolean }) {
  const g = GRADE[grade];
  const r = 30, c = 2 * Math.PI * r;
  return (
    <section className="flex items-center gap-5 rounded-2xl border border-black/[0.06] bg-white p-5 shadow-[0_1px_2px_rgb(0_0_0/0.04)] dark:border-white/10 dark:bg-white/[0.04]">
      <div className="relative h-[76px] w-[76px] shrink-0" role="img" aria-label={`Điểm SEO ${score} trên 100, ${g.label}`}>
        <svg viewBox="0 0 76 76" className="h-full w-full -rotate-90">
          <circle cx="38" cy="38" r={r} fill="none" strokeWidth="7" className="stroke-zinc-100 dark:stroke-white/10" />
          <circle cx="38" cy="38" r={r} fill="none" strokeWidth="7" strokeLinecap="round" stroke={g.ring}
            strokeDasharray={c} strokeDashoffset={c * (1 - score / 100)} className="transition-[stroke-dashoffset] duration-500" />
        </svg>
        <span className="absolute inset-0 grid place-items-center text-[1.375rem] font-semibold tabular-nums tracking-tight text-zinc-900 dark:text-white">{score}</span>
      </div>
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-2">
          <span className="text-[0.9375rem] font-semibold tracking-tight text-zinc-900 dark:text-white">Điểm SEO</span>
          <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${g.chip}`}><g.Icon className="h-3 w-3" />{g.label}</span>
        </p>
        <p className="mt-1 text-[13px] text-zinc-500">
          Cơ bản <span className="font-medium tabular-nums text-zinc-700 dark:text-slate-200">{base}/100</span>
          {' · '}Từ khoá <span className="font-medium tabular-nums text-zinc-700 dark:text-slate-200">{hasKeyword ? `${keywordPassed}/${keywordTotal}` : 'chưa đặt'}</span>
        </p>
        <p className="mt-1 text-xs leading-relaxed text-zinc-500">
          {hasKeyword ? 'Sửa các mục chưa đạt ở "Từ khoá chính" và "Kiểm tra" bên dưới để tăng điểm.' : 'Nhập từ khoá chính bên dưới để tính đủ điểm (40% điểm đến từ từ khoá).'}
        </p>
      </div>
    </section>
  );
}

/**
 * An article's SEO: how it shows on Google and when shared, the override fields, and the checks.
 * Used by the SEO sheet on the web editor and by the editor framed inside Claude.
 */
export default function ArticleSeoPanel({ article, fields: f, onChange, canEdit, canEditKeyword = canEdit }: {
  article: SeoArticle;
  fields: ArticleSeoFields;
  onChange: (next: ArticleSeoFields) => void;
  /** The SEO overrides (admins). */
  canEdit: boolean;
  /** The focus keyword only drives the checks, so the author may set it too. */
  canEditKeyword?: boolean;
}) {
  const set = (k: keyof ArticleSeoFields) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    onChange({ ...f, [k]: e.target.value });

  // What search engines and social cards will actually show.
  const shownTitle = (f.seoTitle || article.title || 'Tiêu đề bài viết').trim();
  const shownDesc = (f.seoDescription || article.summary || '').trim();
  const shareImage = f.ogImage || article.cover || article.thumbnail || '';
  const issues = useMemo(() => seoCheck({
    title: article.title, slug: article.slug, summary: article.summary || null, content: article.content, tags: article.tags,
    seoTitle: f.seoTitle || null, seoDescription: f.seoDescription || null, canonicalUrl: f.canonicalUrl || null, ogImage: f.ogImage || null,
    thumbnail: article.thumbnail || null, cover: article.cover || null,
  }), [article, f]);
  const errors = issues.filter(i => i.level === 'error').length;
  const kw = useMemo(() => keywordCheck(f.focusKeyword, {
    title: article.title, slug: article.slug, summary: article.summary || null, content: article.content, tags: article.tags,
    seoTitle: f.seoTitle || null, seoDescription: f.seoDescription || null,
  }), [article, f]);
  const kwPassed = kw.checks.filter(c => c.ok).length;
  const score = seoScore(issues, kw);
  const [net, setNet] = useState<Network>('facebook');

  return (
    <>
      <ScoreCard {...score} hasKeyword={kw.checks.length > 0} />

      {/* Focus keyword: where it appears in what search engines weigh. */}
      <SeoCard icon={<KeyRound className="h-4 w-4" />} title="Từ khoá chính"
        aside={f.focusKeyword.trim() && (
          <span className={`rounded-full px-2.5 py-1 text-[11px] font-medium tabular-nums ${kwPassed === kw.checks.length ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300' : kwPassed >= kw.checks.length - 2 ? 'bg-amber-500/10 text-amber-700 dark:text-amber-300' : 'bg-rose-500/10 text-rose-600'}`}>
            {kwPassed}/{kw.checks.length} đạt
          </span>
        )}>
        <SeoField label="Cụm từ người đọc sẽ gõ trên Google" hint="Một cụm chính, ví dụ: MCP là gì, kết nối AI với Revit. Chỉ dùng để kiểm tra, không hiện trên trang.">
          <input value={f.focusKeyword} onChange={e => onChange({ ...f, focusKeyword: e.target.value })} maxLength={100} disabled={!canEditKeyword}
            placeholder="Nhập từ khoá chính…" className={`${seoInputCls} disabled:opacity-60`} />
        </SeoField>
        {kw.checks.length > 0 && (
          <ul className="mt-4 grid gap-x-6 sm:grid-cols-2">
            {kw.checks.map(c => (
              <li key={c.label} className="flex gap-2.5 border-t border-black/[0.05] py-2.5 text-[13px] leading-relaxed dark:border-white/10">
                {c.ok ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" /> : <Circle className="mt-0.5 h-4 w-4 shrink-0 text-zinc-300 dark:text-zinc-600" />}
                <span><span className="font-medium text-zinc-900 dark:text-white">{c.label}</span> <span className="text-zinc-500">{c.hint}</span></span>
              </li>
            ))}
          </ul>
        )}
      </SeoCard>

      {/* How it shows: the Google result, full width, then the share card. */}
      <div>
        <div className="grid gap-4">
          <SeoCard icon={<Search className="h-4 w-4" />} title="Trên Google" className="min-w-0">
            <div className="rounded-xl bg-zinc-50 p-4 dark:bg-white/[0.03]">
              <p className="flex min-w-0 items-center gap-2 text-xs text-zinc-500">
                <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-white text-[10px] font-bold text-[var(--color-primary)] shadow-sm dark:bg-white/10">L</span>
                <span className="min-w-0 truncate">lenote.dev › article › {article.slug || 'duong-dan-bai'}</span>
              </p>
              <p className="mt-1.5 line-clamp-2 text-[1.0625rem] leading-snug text-[#1a0dab] dark:text-[#8ab4f8]">{shownTitle}</p>
              <p className="mt-1 line-clamp-3 text-[13px] leading-relaxed text-zinc-600 dark:text-slate-400">{shownDesc || 'Chưa có mô tả: Google sẽ tự lấy một đoạn trong bài.'}</p>
            </div>
          </SeoCard>
          <SeoCard icon={<Share2 className="h-4 w-4" />} title="Khi chia sẻ" className="min-w-0">
            <div>
            <div role="tablist" aria-label="Mạng xã hội" className="ui-segmented ui-segmented-sm ui-segmented-fill mb-3">
              {NETWORKS.map(n => <button key={n.id} type="button" role="tab" aria-selected={net === n.id} onClick={() => setNet(n.id)}>{n.label}</button>)}
            </div>
            <SharePreview net={net} image={shareImage} title={shownTitle} desc={shownDesc} />
            </div>
          </SeoCard>
        </div>
      </div>

      <SeoCard icon={<SlidersHorizontal className="h-4 w-4" />} title="Tuỳ chỉnh SEO"
        aside={canEdit ? <span className="text-right text-xs text-zinc-500 max-[520px]:hidden">Để trống: dùng tiêu đề, tóm tắt, ảnh bìa</span> : <span className="flex items-center gap-1 rounded-full bg-zinc-100 px-2.5 py-1 text-[11px] font-medium text-zinc-500 dark:bg-white/10"><Lock className="h-3 w-3" /> Quản trị viên</span>}>
        <fieldset disabled={!canEdit} className="space-y-5 disabled:opacity-60">
          <SeoField label="Tiêu đề SEO" counter={<Counter n={f.seoTitle.length} min={SEO.title.min} max={SEO.title.max} />} hint={`Nên ${SEO.title.min}–${SEO.title.max} ký tự, có từ khoá chính.`}>
            <input value={f.seoTitle} onChange={set('seoTitle')} maxLength={100} placeholder={article.title || 'Dùng tiêu đề bài'} className={seoInputCls} />
          </SeoField>
          <SeoField label="Mô tả SEO" counter={<Counter n={f.seoDescription.length} min={SEO.description.min} max={SEO.description.max} />} hint={`Nên ${SEO.description.min}–${SEO.description.max} ký tự: đoạn hiện dưới tiêu đề trên Google.`}>
            <textarea value={f.seoDescription} onChange={set('seoDescription')} maxLength={300} rows={4} placeholder={article.summary || 'Dùng tóm tắt của bài'} className={`${seoInputCls} resize-none`} />
          </SeoField>
          <div className="grid gap-5 sm:grid-cols-2">
            <SeoField label="Ảnh chia sẻ" hint="Hiện khi chia sẻ lên Facebook, Zalo, X. Để trống thì dùng ảnh bìa.">
              <input value={f.ogImage} onChange={set('ogImage')} placeholder="https://… (1200×630)" className={seoInputCls} />
            </SeoField>
            <SeoField label="Canonical URL" hint="Chỉ điền khi bài là bản đăng lại, trỏ về bản gốc.">
              <input value={f.canonicalUrl} onChange={set('canonicalUrl')} placeholder="https://…" className={seoInputCls} />
            </SeoField>
          </div>
        </fieldset>
      </SeoCard>

      <SeoCard icon={<CheckCircle2 className="h-4 w-4" />} title="Kiểm tra"
        aside={issues.length === 0
          ? <span className="rounded-full bg-emerald-500/10 px-2.5 py-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">Đạt</span>
          : <span className={`rounded-full px-2.5 py-1 text-[11px] font-medium ${errors ? 'bg-rose-500/10 text-rose-600' : 'bg-amber-500/10 text-amber-700 dark:text-amber-300'}`}>{issues.length} gợi ý</span>}>
        {issues.length === 0 ? (
          <p className="flex items-center gap-2 text-sm text-emerald-700 dark:text-emerald-300"><CheckCircle2 className="h-4 w-4" /> Bài viết đạt các tiêu chí cơ bản.</p>
        ) : (
          <ul className="divide-y divide-black/[0.05] dark:divide-white/10">
            {issues.map(i => (
              <li key={i.text} className="flex gap-2.5 py-2.5 text-[13px] leading-relaxed text-zinc-700 first:pt-0 last:pb-0 dark:text-slate-300">
                <AlertCircle className={`mt-0.5 h-4 w-4 shrink-0 ${i.level === 'error' ? 'text-rose-500' : 'text-amber-500'}`} />
                <span>{i.text}</span>
              </li>
            ))}
          </ul>
        )}
      </SeoCard>
    </>
  );
}
