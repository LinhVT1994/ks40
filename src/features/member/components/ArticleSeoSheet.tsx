'use client';

import { useEffect, useMemo, useState, useTransition } from 'react';
import { AlertCircle, CheckCircle2, Info, Loader2, Search, X } from 'lucide-react';
import { getArticleSeoAction, saveArticleSeoAction, type ArticleSeoFields } from '@/features/member/actions/write';
import { seoCheck, SEO } from '@/features/mcp/lib/seo';

type Props = {
  open: boolean;
  onClose: () => void;
  articleId: string;
  /** The live editor values, so the preview and checks follow what is being written. */
  article: { title: string; slug: string; summary: string; content: string; tags: string[]; cover?: string; thumbnail?: string };
};

const EMPTY: ArticleSeoFields = { seoTitle: '', seoDescription: '', canonicalUrl: '', ogImage: '' };
const inputCls = 'w-full rounded-xl border border-zinc-300 bg-white px-3 py-2.5 text-sm text-zinc-800 outline-none transition-shadow placeholder:text-zinc-400 focus:ring-2 focus:ring-primary/25 dark:border-white/10 dark:bg-white/5 dark:text-white';

function Counter({ n, min, max }: { n: number; min: number; max: number }) {
  const tone = n === 0 ? 'text-zinc-400' : n < min ? 'text-amber-500' : n > max ? 'text-rose-500' : 'text-emerald-600';
  return <span className={`tabular-nums text-xs ${tone}`}>{n}/{max}</span>;
}

/** Slide-over to edit an article's SEO title, description, canonical URL and share image, with previews and checks. */
export default function ArticleSeoSheet({ open, onClose, articleId, article }: Props) {
  const [fields, setFields] = useState<ArticleSeoFields | null>(null);
  const [canEdit, setCanEdit] = useState(true);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [saving, startSave] = useTransition();

  useEffect(() => {
    if (!open) return;
    getArticleSeoAction(articleId)
      .then(r => { setFields(r ?? EMPTY); setCanEdit(r?.canEdit ?? false); setMessage(null); })
      .catch(() => { setFields(EMPTY); setMessage({ ok: false, text: 'Không tải được SEO của bài.' }); });
  }, [open, articleId]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const f = fields ?? EMPTY;
  const set = (k: keyof ArticleSeoFields) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setFields({ ...f, [k]: e.target.value });

  // What search engines and social cards will actually show.
  const shownTitle = (f.seoTitle || article.title || 'Tiêu đề bài viết').trim();
  const shownDesc = (f.seoDescription || article.summary || '').trim();
  const shareImage = f.ogImage || article.cover || article.thumbnail || '';
  const issues = useMemo(() => seoCheck({
    title: article.title, slug: article.slug, summary: article.summary || null, content: article.content, tags: article.tags,
    seoTitle: f.seoTitle || null, seoDescription: f.seoDescription || null, canonicalUrl: f.canonicalUrl || null, ogImage: f.ogImage || null,
    thumbnail: article.thumbnail || null, cover: article.cover || null,
  }), [article, f]);

  const save = () => startSave(async () => {
    const r = await saveArticleSeoAction(articleId, f);
    setMessage(r.success ? { ok: true, text: 'Đã lưu SEO.' } : { ok: false, text: r.error });
  });

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[200] flex justify-end" role="dialog" aria-modal="true" aria-labelledby="seo-sheet-title">
      <button type="button" aria-label="Đóng" onClick={onClose} className="absolute inset-0 bg-black/30 backdrop-blur-[2px] animate-in fade-in duration-200" />
      <div className="relative flex h-full w-full max-w-xl flex-col bg-white shadow-2xl animate-in slide-in-from-right duration-300 dark:bg-slate-950">
        <header className="flex items-center justify-between border-b border-zinc-200 px-6 py-4 dark:border-white/10">
          <div>
            <h2 id="seo-sheet-title" className="text-lg font-semibold text-zinc-800 dark:text-white">SEO</h2>
            <p className="text-xs text-zinc-500">Để trống ô nào thì trang dùng tiêu đề, tóm tắt và ảnh bìa của bài.</p>
          </div>
          <button type="button" onClick={onClose} className="rounded-full p-2 text-zinc-500 hover:bg-zinc-100 dark:hover:bg-white/10" aria-label="Đóng"><X className="h-5 w-5" /></button>
        </header>

        {!fields ? (
          <div className="flex flex-1 items-center justify-center text-zinc-500"><Loader2 className="h-5 w-5 animate-spin" /></div>
        ) : (
          <div className="flex-1 space-y-8 overflow-y-auto px-6 py-6">
            {!canEdit && (
              <p className="flex gap-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-700 dark:bg-amber-500/10 dark:text-amber-300">
                <Info className="mt-0.5 h-4 w-4 shrink-0" /> Bài đã được duyệt: chỉ quản trị viên sửa SEO được. Bạn vẫn xem được gợi ý bên dưới.
              </p>
            )}

            {/* Google result preview */}
            <section>
              <p className="mb-2 flex items-center gap-1.5 text-xs font-medium text-zinc-500"><Search className="h-3.5 w-3.5" /> Xem trước trên Google</p>
              <div className="rounded-2xl border border-zinc-200 p-4 dark:border-white/10">
                <p className="truncate text-xs text-zinc-500">lenote.dev › article › {article.slug || 'duong-dan-bai'}</p>
                <p className="mt-1 line-clamp-1 text-lg leading-snug text-[#1a0dab] dark:text-[#8ab4f8]">{shownTitle}</p>
                <p className="mt-1 line-clamp-2 text-sm text-zinc-600 dark:text-slate-400">{shownDesc || 'Chưa có mô tả: Google sẽ tự lấy một đoạn trong bài.'}</p>
              </div>
            </section>

            <fieldset disabled={!canEdit} className="space-y-5 disabled:opacity-60">
              <label className="block">
                <span className="mb-1.5 flex items-center justify-between text-sm font-medium text-zinc-700 dark:text-slate-200">
                  Tiêu đề SEO <Counter n={f.seoTitle.length} min={SEO.title.min} max={SEO.title.max} />
                </span>
                <input value={f.seoTitle} onChange={set('seoTitle')} maxLength={100} placeholder={article.title || 'Dùng tiêu đề bài'} className={inputCls} />
                <span className="mt-1 block text-xs text-zinc-500">Nên {SEO.title.min}–{SEO.title.max} ký tự, có từ khoá chính.</span>
              </label>

              <label className="block">
                <span className="mb-1.5 flex items-center justify-between text-sm font-medium text-zinc-700 dark:text-slate-200">
                  Mô tả SEO <Counter n={f.seoDescription.length} min={SEO.description.min} max={SEO.description.max} />
                </span>
                <textarea value={f.seoDescription} onChange={set('seoDescription')} maxLength={300} rows={3} placeholder={article.summary || 'Dùng tóm tắt của bài'} className={`${inputCls} resize-none`} />
                <span className="mt-1 block text-xs text-zinc-500">Nên {SEO.description.min}–{SEO.description.max} ký tự: đoạn hiện dưới tiêu đề trên Google.</span>
              </label>

              <label className="block">
                <span className="mb-1.5 block text-sm font-medium text-zinc-700 dark:text-slate-200">Ảnh chia sẻ (OG image)</span>
                <input value={f.ogImage} onChange={set('ogImage')} placeholder="https://… (1200×630)" className={inputCls} />
                <span className="mt-1 block text-xs text-zinc-500">Ảnh hiện khi chia sẻ lên Facebook, Zalo, X. Để trống thì dùng ảnh bìa.</span>
              </label>

              <label className="block">
                <span className="mb-1.5 block text-sm font-medium text-zinc-700 dark:text-slate-200">Canonical URL</span>
                <input value={f.canonicalUrl} onChange={set('canonicalUrl')} placeholder="https://… (chỉ khi bài đăng lại từ nơi khác)" className={inputCls} />
                <span className="mt-1 block text-xs text-zinc-500">Chỉ điền khi bài này là bản đăng lại; trỏ về bản gốc để Google không coi là trùng lặp.</span>
              </label>
            </fieldset>

            {/* Share card preview */}
            <section>
              <p className="mb-2 text-xs font-medium text-zinc-500">Xem trước khi chia sẻ</p>
              <div className="overflow-hidden rounded-2xl border border-zinc-200 dark:border-white/10">
                <div className="aspect-[1200/630] bg-zinc-100 dark:bg-white/5">
                  {/* eslint-disable-next-line @next/next/no-img-element -- arbitrary external URL typed by the author */}
                  {shareImage ? <img src={shareImage} alt="" className="h-full w-full object-cover" /> : <div className="flex h-full items-center justify-center text-xs text-zinc-400">Ảnh tạo tự động từ tiêu đề</div>}
                </div>
                <div className="p-3">
                  <p className="text-[11px] uppercase text-zinc-500">lenote.dev</p>
                  <p className="line-clamp-1 font-semibold text-zinc-800 dark:text-white">{shownTitle}</p>
                  {shownDesc && <p className="line-clamp-1 text-sm text-zinc-500">{shownDesc}</p>}
                </div>
              </div>
            </section>

            {/* Checks */}
            <section>
              <p className="mb-2 text-xs font-medium text-zinc-500">Kiểm tra SEO</p>
              {issues.length === 0 ? (
                <p className="flex items-center gap-2 text-sm text-emerald-600"><CheckCircle2 className="h-4 w-4" /> Bài viết đạt các tiêu chí cơ bản.</p>
              ) : (
                <ul className="space-y-2">
                  {issues.map(i => (
                    <li key={i.text} className="flex gap-2 text-sm text-zinc-600 dark:text-slate-300">
                      <AlertCircle className={`mt-0.5 h-4 w-4 shrink-0 ${i.level === 'error' ? 'text-rose-500' : 'text-amber-500'}`} />
                      <span>{i.text}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        )}

        <footer className="flex items-center justify-between gap-3 border-t border-zinc-200 px-6 py-4 dark:border-white/10">
          <p className={`text-sm ${message ? (message.ok ? 'text-emerald-600' : 'text-rose-500') : 'text-transparent'}`} role="status">{message?.text ?? '.'}</p>
          <div className="flex gap-2">
            <button type="button" onClick={onClose} className="ui-pill ui-pill-glass !h-9 !text-sm">Đóng</button>
            <button type="button" onClick={save} disabled={!fields || !canEdit || saving} className="ui-pill ui-pill-primary !h-9 !text-sm">
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Lưu SEO'}
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}
