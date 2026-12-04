'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Eye, FileText, Search } from 'lucide-react';
import MemberStep2 from '@/features/member/components/MemberStep2';
import ArticleSeoPanel, { SeoCard, SeoField, seoInputCls } from '@/features/member/components/ArticleSeoPanel';
import AppLoader from '@/components/shared/AppLoader';
import { setUploadAuthorization } from '@/lib/compress-image';
import type { TopicItem } from '@/features/admin/actions/topic';
import type { SeriesContext } from '@/features/member/components/SeriesBanner';

type Loaded = {
  article: {
    id: string; title: string; slug: string; audience: 'PUBLIC' | 'MEMBERS' | 'PREMIUM' | 'PRIVATE'; summary: string | null; overview: string | null; objectives: string | null; content: string;
    status: string; cover: string | null; coverPosition: string | null; thumbnail: string | null; thumbnailPosition: string | null;
    seoTitle: string | null; seoDescription: string | null; canonicalUrl: string | null; ogImage: string | null; focusKeyword: string | null;
    topic: TopicItem | null; tags: string[]; editable: boolean;
  };
  canEditSeo: boolean;
  author: { name: string; image?: string };
  series: SeriesContext | null;
};
/** What can be changed here: the article's title, link and summary, and (admins) its SEO overrides. The body is written by Claude. */
type Fields = { title: string; slug: string; summary: string; seoTitle: string; seoDescription: string; canonicalUrl: string; ogImage: string; focusKeyword: string };
type Tab = 'preview' | 'seo';


/** Tells the frame's parent (the MCP view inside Claude) what happened, so it can let Claude know. */
const tell = (msg: Record<string, unknown>) => { if (window.parent !== window) window.parent.postMessage({ source: 'lenote-editor', ...msg }, '*'); };

/**
 * Lenote's view of a draft inside Claude: the article as it will look (Xem trước), and its search and share
 * appearance (SEO). The content itself is written in the chat; here the user checks it and fixes the metadata.
 */
export default function EmbedEditor({ id }: { id: string }) {
  const [token, setToken] = useState<string | null>(null);
  const [data, setData] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('preview');
  const [f, setF] = useState<Fields>({ title: '', slug: '', summary: '', seoTitle: '', seoDescription: '', canonicalUrl: '', ogImage: '', focusKeyword: '' });
  const saved = useRef<Fields | null>(null);
  const [saving, setSaving] = useState(false);

  const tokenRef = useRef<string | null>(null);

  useEffect(() => { tell({ type: 'ready', id }); }, [id]);

  useEffect(() => {
    // Read once: the fragment is cleared below, and React may run this effect twice.
    const hash = new URLSearchParams(location.hash.slice(1));
    const t = tokenRef.current ??= hash.get('t');
    if (!t) { setError('Thiếu mã mở trình soạn. Hãy mở lại từ Claude.'); return; }
    setError(null);
    setToken(t);
    setUploadAuthorization(`Bearer ${t}`);
    // Keep the token out of the address bar (and of anything that copies the URL).
    history.replaceState(null, '', location.pathname);
    fetch(`/api/embed/editor/${id}`, { headers: { Authorization: `Bearer ${t}` }, cache: 'no-store' })
      .then(async r => { const j = await r.json(); if (!r.ok) throw new Error(j.error ?? 'Không tải được bản nháp.'); return j as Loaded; })
      .then(j => {
        const a = j.article;
        const v: Fields = {
          title: a.title, slug: a.slug, summary: a.summary ?? '',
          seoTitle: a.seoTitle ?? '', seoDescription: a.seoDescription ?? '', canonicalUrl: a.canonicalUrl ?? '', ogImage: a.ogImage ?? '', focusKeyword: a.focusKeyword ?? '',
        };
        saved.current = v;
        setF(v);
        setData(j);
      })
      .catch(e => setError((e as Error).message));
    return () => setUploadAuthorization(null);
  }, [id]);

  const dirty = !!saved.current && (Object.keys(f) as (keyof Fields)[]).some(k => f[k] !== saved.current![k]);
  const editable = !!data?.article.editable;

  const save = useCallback(async () => {
    if (!token || !saved.current || saving || !editable) return;
    const changes = Object.fromEntries((Object.keys(f) as (keyof Fields)[]).filter(k => f[k] !== saved.current![k]).map(k => [k, f[k]]));
    if (!Object.keys(changes).length) return;
    if ('title' in changes && !f.title.trim()) { setError('Tiêu đề không được để trống.'); return; }
    setSaving(true);
    setError(null);
    try {
      const r = await fetch(`/api/embed/editor/${id}`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify(changes) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? 'Không lưu được.');
      saved.current = { ...f };
      tell({ type: 'saved', id, title: f.title, changed: j.changed });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }, [token, f, id, saving, editable]);

  // No save button: changes save themselves a moment after typing stops (⌘S saves at once).
  useEffect(() => {
    if (!dirty || !editable) return;
    const t = setTimeout(() => void save(), 1200);
    return () => clearTimeout(t);
  }, [f, dirty, editable, save]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') { e.preventDefault(); void save(); } };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [save]);

  if (!data) {
    if (!error) return <AppLoader caption="Đang mở trình soạn" />;
    return <div className="h-[100dvh] grid place-items-center p-6 text-center text-sm text-zinc-500">{error}</div>;
  }

  const set = (k: keyof Fields) => (v: string) => setF(p => ({ ...p, [k]: v }));
  const a = data.article;
  const series = data.series && { ...data.series, articles: data.series.articles.map((x, i) => i === data.series!.currentIndex ? { ...x, title: f.title, slug: f.slug } : x) };

  return (
    <div className="relative h-[100dvh] flex flex-col overflow-hidden bg-white dark:bg-slate-950">
      {/* No header: navigation is in the Lenote view's bar above, the views float at the bottom, and
          changes save themselves (⌘S at once). Only saving and errors are shown, just above the views. */}
      {(error || saving || dirty) && (
        <p role="status" className={`absolute bottom-[4.25rem] left-1/2 z-50 flex -translate-x-1/2 items-center gap-1.5 whitespace-nowrap rounded-full bg-white/90 px-3 py-1 text-xs shadow-sm backdrop-blur dark:bg-slate-900/90 ${error ? 'text-red-600' : 'text-zinc-500'}`}>
          <span aria-hidden className={`h-1.5 w-1.5 shrink-0 rounded-full ${error ? 'bg-red-500' : 'animate-pulse bg-sky-500'}`} />
          {error ?? (saving ? 'Đang lưu…' : 'Sắp lưu…')}
        </p>
      )}

      {/* The two views, floating at the bottom centre. */}
      <div role="tablist" aria-label="Trình soạn"
        className="ui-segmented absolute bottom-4 left-1/2 z-50 -translate-x-1/2 !rounded-full !border !border-black/[0.08] !bg-white/80 !p-1 shadow-[0_8px_30px_rgb(0_0_0/0.12)] backdrop-blur-xl dark:!border-white/10 dark:!bg-slate-900/80">
        <button type="button" role="tab" aria-selected={tab === 'preview'} onClick={() => setTab('preview')} className="!rounded-full"><Eye className="h-3.5 w-3.5" /> Xem trước</button>
        <button type="button" role="tab" aria-selected={tab === 'seo'} onClick={() => setTab('seo')} className="!rounded-full"><Search className="h-3.5 w-3.5" /> SEO</button>
      </div>

      {tab === 'preview' ? (
        <div className="flex-1 min-h-0 flex flex-col">
          <MemberStep2
            previewOnly
            title={f.title}
            content={a.content} setContent={() => {}}
            overview={a.overview ?? ''} setOverview={() => {}}
            objectives={a.objectives ?? ''} setObjectives={() => {}}
            topic={a.topic ?? undefined}
            tags={a.tags}
            cover={a.cover ?? ''}
            coverPosition={a.coverPosition ?? '50% 50%'}
            thumbnail={a.thumbnail ?? ''}
            thumbnailPosition={a.thumbnailPosition ?? '50% 50%'}
            author={data.author}
            summary={f.summary}
            series={series}
            audience={a.audience}
            onBack={() => {}}
            onNext={() => {}}
          />
        </div>
      ) : (
        <div className="flex-1 min-h-0 overflow-y-auto bg-[#f5f5f7] dark:bg-slate-950">
          <div className="mx-auto max-w-3xl space-y-4 px-4 pb-24 pt-5 sm:px-6">
            {!editable && <p className="rounded-2xl bg-amber-50 p-3.5 text-sm text-amber-700 dark:bg-amber-500/10 dark:text-amber-300">Bài đã được duyệt nên chỉ xem được ở đây. Sửa bài đã đăng trên Lenote.</p>}

            <SeoCard icon={<FileText className="h-4 w-4" />} title="Bài viết">
              <fieldset disabled={!editable} className="space-y-5 disabled:opacity-60">
                <SeoField label="Tiêu đề">
                  <input value={f.title} onChange={e => set('title')(e.target.value)} placeholder="Tiêu đề bài viết" className={`${seoInputCls} font-medium`} />
                </SeoField>
                <SeoField label="Đường dẫn">
                  <span className="flex items-center overflow-hidden rounded-xl border border-black/[0.08] bg-zinc-50/70 transition focus-within:border-[var(--color-primary)] focus-within:bg-white focus-within:ring-4 focus-within:ring-[var(--color-primary)]/10 dark:border-white/10 dark:bg-white/[0.04]">
                    <span className="shrink-0 border-r border-black/[0.06] bg-zinc-100/80 px-3 py-2.5 font-mono text-xs text-zinc-500 dark:border-white/10 dark:bg-white/[0.04]">lenote.dev/article/</span>
                    <input value={f.slug} onChange={e => set('slug')(e.target.value.toLowerCase().replace(/\s+/g, '-'))} spellCheck={false}
                      className="min-w-0 flex-1 bg-transparent px-3 py-2.5 font-mono text-[13px] text-zinc-800 outline-none dark:text-slate-200" />
                  </span>
                </SeoField>
                <SeoField label="Tóm tắt" hint="1–2 câu. Hiện ở danh sách bài và là mô tả mặc định trên Google.">
                  <textarea value={f.summary} onChange={e => set('summary')(e.target.value)} rows={4} placeholder="Bài này giúp người đọc…" className={`${seoInputCls} resize-none`} />
                </SeoField>
              </fieldset>
            </SeoCard>

            <ArticleSeoPanel
              article={{ title: f.title, slug: f.slug, summary: f.summary, content: a.content, tags: a.tags, cover: a.cover ?? undefined, thumbnail: a.thumbnail ?? undefined }}
              fields={{ seoTitle: f.seoTitle, seoDescription: f.seoDescription, canonicalUrl: f.canonicalUrl, ogImage: f.ogImage, focusKeyword: f.focusKeyword }}
              onChange={next => setF(p => ({ ...p, ...next }))}
              canEdit={editable && data.canEditSeo}
              canEditKeyword={editable}
            />
          </div>
        </div>
      )}
    </div>
  );
}
