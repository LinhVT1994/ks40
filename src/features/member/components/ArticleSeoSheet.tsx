'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import { Info, Loader2, X } from 'lucide-react';
import { getArticleSeoAction, saveArticleSeoAction, type ArticleSeoFields } from '@/features/member/actions/write';
import ArticleSeoPanel, { type SeoArticle } from './ArticleSeoPanel';

type Props = {
  open: boolean;
  onClose: () => void;
  /** Undefined until the draft is first saved: previews and checks work, saving waits. */
  articleId?: string;
  /** The live editor values, so the preview and checks follow what is being written. */
  article: SeoArticle;
};

const EMPTY: ArticleSeoFields = { seoTitle: '', seoDescription: '', canonicalUrl: '', ogImage: '', focusKeyword: '' };
/** Slide-over to edit an article's SEO title, description, canonical URL and share image, with previews and checks. */
export default function ArticleSeoSheet({ open, onClose, articleId, article }: Props) {
  const [fields, setFields] = useState<ArticleSeoFields | null>(articleId ? null : EMPTY);
  const [canEdit, setCanEdit] = useState(true);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [saving, startSave] = useTransition();

  // Opened before the draft existed: what is typed here is the only copy, so never load over it.
  const startedBlank = useRef(false);
  useEffect(() => {
    if (!open) return;
    if (!articleId) {
      startedBlank.current = true;
      return;
    }
    if (startedBlank.current) return;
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


  const save = () => startSave(async () => {
    if (!articleId) return;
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

            {!articleId && (
              <p className="flex gap-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-700 dark:bg-amber-500/10 dark:text-amber-300">
                <Info className="mt-0.5 h-4 w-4 shrink-0" /> Bài chưa có bản nháp. Nhập tiêu đề và chọn chủ đề để bài tự lưu, sau đó bạn lưu được SEO.
              </p>
            )}

            <ArticleSeoPanel article={article} fields={f} onChange={setFields} canEdit={canEdit} />
          </div>
        )}

        <footer className="flex items-center justify-between gap-3 border-t border-zinc-200 px-6 py-4 dark:border-white/10">
          <p className={`text-sm ${message ? (message.ok ? 'text-emerald-600' : 'text-rose-500') : 'text-transparent'}`} role="status">{message?.text ?? '.'}</p>
          <div className="flex gap-2">
            <button type="button" onClick={onClose} className="ui-pill ui-pill-glass !h-9 !text-sm">Đóng</button>
            <button type="button" onClick={save} disabled={!articleId || !fields || !canEdit || saving} className="ui-pill ui-pill-primary !h-9 !text-sm">
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Lưu SEO'}
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}
