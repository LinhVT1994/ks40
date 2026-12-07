'use client';

import { useState, useTransition } from 'react';
import { Copy, Eye, FileText, Loader2, PenLine, Pin, PinOff, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import type { WsDoc } from '../server/workspace';
import { deleteDocAction, saveDocAction } from '../actions/workspace';
import { AiBadge, timeAgo } from './FeedPostCard';
import FeedMarkdown from './FeedMarkdown';
import { CARD } from '../lib/ui';

/*
 * Tab "Ghi chú" of a group: pages in Markdown, pinned ones first. A page opens to read; its editors switch it
 * to writing, with a preview. Members' AIs read the notes over MCP (read_space_workspace).
 */

const K = {
  one: 'ghi chú', icon: FileText, empty: 'Chưa có ghi chú nào',
  hint: 'Biên bản họp, quy ước, link hay, những điều cả nhóm cần nhớ.',
  titleHint: 'Tiêu đề, ví dụ: Quy ước đặt tên family',
  bodyHint: 'Nội dung, Markdown…',
} as const;

export default function DocsPanel({ space, initial, canEdit }: { space: string; initial: WsDoc[]; canEdit: boolean }) {
  const [docs, setDocs] = useState(initial);
  const [openId, setOpenId] = useState<string | null>(initial[0]?.id ?? null);
  // The page being written: a new one (id undefined) or an existing one.
  const [draft, setDraft] = useState<{ id?: string; title: string; content: string } | null>(null);
  const [preview, setPreview] = useState(false);
  const [pending, start] = useTransition();
  const current = docs.find(d => d.id === openId) ?? null;

  const sorted = [...docs].sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt.localeCompare(a.updatedAt));

  const save = () => start(async () => {
    if (!draft) return;
    const r = await saveDocAction({ space, id: draft.id, title: draft.title, content: draft.content });
    if (!r.ok) { toast.error(r.error); return; }
    setDocs(ds => (ds.some(d => d.id === r.doc.id) ? ds.map(d => (d.id === r.doc.id ? r.doc : d)) : [r.doc, ...ds]));
    setOpenId(r.doc.id);
    setDraft(null);
    setPreview(false);
    toast.success(draft.id ? 'Đã lưu.' : `Đã thêm ${K.one}.`);
  });

  const pin = (d: WsDoc) => start(async () => {
    const r = await saveDocAction({ space, id: d.id, title: d.title, content: d.content, pinned: !d.pinned });
    if (r.ok) setDocs(ds => ds.map(x => (x.id === d.id ? r.doc : x))); else toast.error(r.error);
  });

  const remove = (d: WsDoc) => {
    if (!window.confirm(`Xoá "${d.title}"?`)) return;
    start(async () => {
      const r = await deleteDocAction(d.id);
      if (!r.ok) { toast.error(r.error); return; }
      setDocs(ds => ds.filter(x => x.id !== d.id));
      setOpenId(null);
    });
  };

  const copy = async (d: WsDoc) => {
    await navigator.clipboard.writeText(d.content).catch(() => {});
    toast.success('Đã copy nội dung.');
  };

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-[260px_minmax(0,1fr)]">
        {/* The pages. */}
        <aside className={`${CARD} h-fit p-2`}>
          {canEdit && (
            <button type="button" onClick={() => { setDraft({ title: '', content: '' }); setPreview(false); }}
              className="mb-1 flex h-10 w-full items-center gap-2 rounded-2xl px-3 text-[13.5px] font-semibold text-primary transition hover:bg-primary/[0.07]">
              <Plus className="h-4 w-4" />Thêm {K.one}
            </button>
          )}
          {sorted.length === 0 ? (
            <p className="px-3 py-4 text-[13px] text-muted">{K.empty}.</p>
          ) : (
            <ul className="space-y-0.5">
              {sorted.map(d => (
                <li key={d.id}>
                  <button type="button" onClick={() => { setOpenId(d.id); setDraft(null); }} aria-current={openId === d.id && !draft ? 'true' : undefined}
                    className={`flex w-full items-start gap-2.5 rounded-2xl px-3 py-2.5 text-left transition ${openId === d.id && !draft ? 'bg-primary/[0.08]' : 'hover:bg-ink/[0.04] dark:hover:bg-white/[0.05]'}`}>
                    <K.icon className={`mt-0.5 h-4 w-4 shrink-0 ${openId === d.id && !draft ? 'text-primary' : 'text-muted'}`} />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5 text-[13.5px] font-medium text-ink">
                        <span className="truncate">{d.title}</span>{d.pinned && <Pin className="h-3 w-3 shrink-0 text-amber-500" />}
                      </span>
                      <span className="block truncate text-[11.5px] text-muted" suppressHydrationWarning>{d.updatedBy?.name ?? 'Thành viên'} · {timeAgo(d.updatedAt)}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </aside>

        {/* The page open, or being written. */}
        <div className={`${CARD} min-h-[320px] p-5 sm:p-7`}>
          {draft ? (
            <form onSubmit={e => { e.preventDefault(); save(); }} className="flex h-full flex-col gap-3">
              <input autoFocus value={draft.title} onChange={e => setDraft(d => d && { ...d, title: e.target.value })} maxLength={160} placeholder={K.titleHint}
                className="w-full bg-transparent text-[22px] font-semibold tracking-tight text-ink outline-none placeholder:font-normal placeholder:text-muted" />
              {preview ? (
                <div className="min-h-[240px] rounded-2xl bg-ink/[0.03] px-4 py-3 text-[15px] dark:bg-white/[0.04]"><FeedMarkdown content={draft.content || '_Trống_'} /></div>
              ) : (
                <textarea value={draft.content} onChange={e => setDraft(d => d && { ...d, content: e.target.value })} maxLength={20000} placeholder={K.bodyHint}
                  className={`field-sizing-content block min-h-[240px] w-full resize-none rounded-2xl bg-ink/[0.03] px-4 py-3 text-[16px] leading-relaxed text-ink outline-none placeholder:text-muted focus:ring-2 focus:ring-primary/20 sm:text-[14.5px] dark:bg-white/[0.04]`} />
              )}
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" onClick={() => setPreview(p => !p)} className="inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-sm text-muted transition hover:bg-ink/[0.05] hover:text-ink">
                  {preview ? <PenLine className="h-4 w-4" /> : <Eye className="h-4 w-4" />}{preview ? 'Viết' : 'Xem trước'}
                </button>
                <span className="text-xs tabular-nums text-muted">{draft.content.length.toLocaleString('vi-VN')}/20.000</span>
                <span className="ml-auto flex gap-2">
                  <button type="button" onClick={() => setDraft(null)} className="ui-pill ui-pill-glass !h-9">Huỷ</button>
                  <button type="submit" disabled={pending || !draft.title.trim()} className="ui-pill ui-pill-primary !h-9 inline-flex items-center gap-2 disabled:opacity-50">
                    {pending && <Loader2 className="h-4 w-4 animate-spin" />}Lưu
                  </button>
                </span>
              </div>
            </form>
          ) : current ? (
            <article>
              <header className="flex flex-wrap items-start gap-3">
                <div className="min-w-0 flex-1">
                  <h2 className="flex flex-wrap items-center gap-2 text-[22px] font-semibold tracking-tight text-ink">
                    {current.title}{current.viaAi && <AiBadge client={current.aiClient} />}
                  </h2>
                  <p className="mt-1 text-[12.5px] text-muted" suppressHydrationWarning>Sửa lần cuối bởi {current.updatedBy?.name ?? 'thành viên'} · {timeAgo(current.updatedAt)}</p>
                </div>
                <div className="flex items-center gap-1">
                  <button type="button" onClick={() => copy(current)} title="Copy nội dung" className="rounded-full p-2 text-muted transition hover:bg-ink/[0.05] hover:text-ink"><Copy className="h-4 w-4" /></button>
                  {canEdit && (
                    <>
                      <button type="button" onClick={() => pin(current)} title={current.pinned ? 'Bỏ ghim' : 'Ghim lên đầu'} className="rounded-full p-2 text-muted transition hover:bg-ink/[0.05] hover:text-amber-600">
                        {current.pinned ? <PinOff className="h-4 w-4" /> : <Pin className="h-4 w-4" />}
                      </button>
                      <button type="button" onClick={() => { setDraft({ id: current.id, title: current.title, content: current.content }); setPreview(false); }}
                        className="inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-sm font-medium text-ink ring-1 ring-line transition hover:ring-primary/40 hover:text-primary">
                        <PenLine className="h-4 w-4" />Sửa
                      </button>
                      <button type="button" onClick={() => remove(current)} title="Xoá" className="rounded-full p-2 text-muted transition hover:bg-rose-500/10 hover:text-rose-600"><Trash2 className="h-4 w-4" /></button>
                    </>
                  )}
                </div>
              </header>
              <div className="mt-5 text-[15px]">
                {current.content ? <FeedMarkdown content={current.content} /> : <p className="text-muted">Trang trống.</p>}
              </div>
            </article>
          ) : (
            <div className="grid h-full min-h-[260px] place-items-center text-center">
              <div>
                <K.icon className="mx-auto h-10 w-10 text-muted/60" />
                <p className="mt-3 font-semibold text-ink">{docs.length ? 'Chọn một trang bên trái' : K.empty}</p>
                <p className="mx-auto mt-1 max-w-sm text-sm text-muted">{K.hint}</p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
