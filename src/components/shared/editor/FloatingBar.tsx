'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle, ArrowLeft, BookOpen, CaseSensitive, Check, ChevronsDownUp, Columns2, Eye, Flame, GalleryHorizontal, Info, LayoutGrid, Lightbulb,
  Link2, ListOrdered, Loader2, MessageCircleQuestion, PanelTop, Plus, ShieldAlert, SquareArrowOutUpRight, X, Youtube,
} from 'lucide-react';

/*
 * The floating menus both writing modes share (Dropbox Paper style): a dark bar over the selection for
 * formatting, and a "+" on an empty line for inserting media and blocks.
 */

export const BAR = 'rounded-xl bg-zinc-900 text-white shadow-xl shadow-zinc-900/20 ring-1 ring-black/5 dark:bg-zinc-800 dark:ring-white/10';

export function Sep() {
  return <span className="mx-0.5 h-5 w-px shrink-0 bg-white/15" />;
}

/** A menu button. It keeps the editor's selection (no focus steal on mouse down). */
export function Tool({ label, on = false, danger, onClick, children }: { label: string; on?: boolean; danger?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" title={label} aria-label={label} aria-pressed={on}
      onMouseDown={e => e.preventDefault()} onClick={onClick}
      className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg transition-colors ${
        on ? 'bg-white/15 text-sky-300' : danger ? 'text-zinc-300 hover:bg-rose-500/20 hover:text-rose-300' : 'text-zinc-300 hover:bg-white/10 hover:text-white'
      }`}>
      {children}
    </button>
  );
}

/** A menu button with an icon and a short label. Keeps the editor's selection. */
export function Chip({ label, title, onClick, children }: { label: string; title?: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" title={title ?? label} onMouseDown={e => e.preventDefault()} onClick={onClick}
      className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-[13px] font-medium text-zinc-200 transition-colors hover:bg-white/10 hover:text-white">
      {children} {label}
    </button>
  );
}

/** The round "+" that opens the insert menu. */
export function PlusButton({ open, busy, onClick, icon }: { open: boolean; busy?: boolean; onClick: () => void; icon: React.ReactNode }) {
  return (
    <button type="button" aria-label={open ? 'Đóng menu chèn' : 'Chèn ảnh, video, bảng…'} aria-expanded={open}
      onMouseDown={e => e.preventDefault()} onClick={onClick}
      className={`grid h-7 w-7 place-items-center rounded-full border transition-all duration-200 ${open
        ? 'rotate-45 border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-900'
        : 'border-zinc-300 bg-white text-zinc-400 hover:border-zinc-500 hover:text-zinc-700 dark:border-white/20 dark:bg-transparent dark:text-slate-400 dark:hover:border-white/50 dark:hover:text-white'}`}>
      {busy ? <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" /> : icon}
    </button>
  );
}

/** A URL field inside a floating bar, for a link or a video. */
export function UrlPrompt({ kind, value, onChange, onSubmit, onClose, removeLabel, busy }: {
  kind: 'link' | 'video' | 'glossary' | 'card';
  value: string;
  onChange: (v: string) => void;
  onSubmit: () => void;
  onClose: () => void;
  /** Shown on the submit button when the field is empty (e.g. "Bỏ link"). */
  removeLabel?: string;
  /** The page is being read. */
  busy?: boolean;
}) {
  return (
    <form onSubmit={e => { e.preventDefault(); onSubmit(); }} className="flex items-center gap-1 p-1">
      {kind === 'link' || kind === 'card' ? <Link2 className="ml-1.5 h-4 w-4 shrink-0 text-zinc-400" />
        : kind === 'glossary' ? <BookOpen className="ml-1.5 h-4 w-4 shrink-0 text-primary" />
        : <Youtube className="ml-1.5 h-4 w-4 shrink-0 text-rose-400" />}
      <input autoFocus value={value} onChange={e => onChange(e.target.value)}
        onKeyDown={e => { if (e.key === 'Escape') { e.preventDefault(); onClose(); } }}
        placeholder={kind === 'card' ? 'Dán link trang web để tạo thẻ…' : kind === 'link' ? 'Dán đường link…' : kind === 'glossary' ? 'Mã thuật ngữ, ví dụ api-gateway' : 'Dán link YouTube hoặc Vimeo…'}
        aria-label={kind === 'link' || kind === 'card' ? 'Đường link' : kind === 'glossary' ? 'Mã thuật ngữ' : 'Link video'}
        className="w-56 min-w-0 bg-transparent px-1.5 py-1 text-sm text-white placeholder:text-zinc-500 outline-none sm:w-72" />
      <button type="submit" disabled={busy} className="inline-flex h-7 items-center gap-1 rounded-lg bg-white px-2.5 text-xs font-semibold text-zinc-900 hover:bg-zinc-200">
        {busy ? <><Loader2 className="h-3.5 w-3.5 animate-spin" /> Đang đọc…</> : removeLabel && !value.trim() ? removeLabel : <><Check className="h-3.5 w-3.5" /> Xong</>}
      </button>
      <button type="button" onClick={onClose} aria-label="Đóng"
        className="grid h-7 w-7 place-items-center rounded-lg text-zinc-400 hover:bg-white/10 hover:text-white">
        <X className="h-4 w-4" />
      </button>
    </form>
  );
}

/** Lenote's callouts (see MarkdownViewer): `> [!TYPE]` then the text. */
export const CALLOUTS = [
  { type: 'NOTE', label: 'Thông tin', icon: Info, color: 'text-blue-300' },
  { type: 'TIP', label: 'Mẹo nhỏ', icon: Lightbulb, color: 'text-emerald-300' },
  { type: 'IMPORTANT', label: 'Quan trọng', icon: Flame, color: 'text-indigo-300' },
  { type: 'WARNING', label: 'Lưu ý', icon: AlertTriangle, color: 'text-amber-300' },
  { type: 'CAUTION', label: 'Cẩn trọng', icon: ShieldAlert, color: 'text-rose-300' },
] as const;

export type CalloutType = (typeof CALLOUTS)[number]['type'];

/** The Markdown that starts a callout's first line, for the editor's own use. */
export const CALLOUT_TEMPLATE = (type: string) => `> [!${type}]\n> Nội dung`;
export const DETAILS_TEMPLATE = '> [!DETAILS]\n> Tiêu đề phần thu gọn\n> Nội dung bên trong';

/**
 * Lenote's own blocks, floating at the bottom of the editor: callouts, a collapsible section, an image carousel,
 * a drop cap, a link to a glossary term, a choice for the reader, steps and a link card. Fields open in the bar itself.
 */
export function LenoteBar({ field, onCallout, onDetails, onCarousel, onDropCap, onGlossary, onTabs, onSteps, onAsk, onWhen, onPhotos, onColumns, onCard }: {
  field: null | { kind: 'glossary' | 'card'; busy?: boolean; value: string; onChange: (v: string) => void; onSubmit: () => void; onClose: () => void; removable?: boolean };
  onCallout: (type: CalloutType) => void;
  onDetails: () => void;
  onCarousel: () => void;
  onDropCap: () => void;
  onGlossary: () => void;
  onTabs: () => void;
  onSteps: () => void;
  onAsk: () => void;
  onWhen: () => void;
  onPhotos: () => void;
  onColumns: () => void;
  onCard: () => void;
}) {
  const [picking, setPicking] = useState(false);
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); } };
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', esc, true);
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', esc, true); };
  }, [open]);

  // `often`: on the bar itself ("wide": only where there is room). Everything is in the menu.
  const blocks: { label: string; about: string; icon: typeof Info; color: string; run: () => void; often?: 'always' | 'wide' }[] = [
    { label: 'Ghi chú', about: 'Hộp thông tin, mẹo, lưu ý…', icon: Info, color: 'text-blue-300', run: () => setPicking(true), often: 'always' },
    { label: 'Các bước', about: 'Hướng dẫn tự đánh số', icon: ListOrdered, color: 'text-emerald-300', run: onSteps, often: 'always' },
    { label: 'Lưới ảnh', about: 'Nhiều ảnh cạnh nhau, 4 ảnh 4 ô', icon: LayoutGrid, color: 'text-teal-300', run: onPhotos, often: 'wide' },
    { label: 'Chia cột', about: 'Nội dung thành 2 đến 4 cột', icon: Columns2, color: 'text-teal-300', run: onColumns },
    { label: 'Lựa chọn', about: 'Bấm mục nào hiện nội dung mục đó', icon: PanelTop, color: 'text-sky-300', run: onTabs, often: 'wide' },
    { label: 'Hỏi người đọc', about: 'Bài đổi theo câu trả lời', icon: MessageCircleQuestion, color: 'text-fuchsia-300', run: onAsk },
    { label: 'Chỉ hiện khi', about: 'Phần dành cho một câu trả lời', icon: Eye, color: 'text-fuchsia-300', run: onWhen },
    { label: 'Thu gọn', about: 'Câu hỏi, bấm để mở câu trả lời', icon: ChevronsDownUp, color: 'text-zinc-300', run: onDetails },
    { label: 'Thẻ link', about: 'Link kèm ảnh và mô tả của trang', icon: SquareArrowOutUpRight, color: 'text-rose-300', run: onCard },
    { label: 'Băng chuyền ảnh', about: 'Nhiều ảnh, lướt từng ảnh', icon: GalleryHorizontal, color: 'text-violet-300', run: onCarousel },
    { label: 'Chữ đầu lớn', about: 'Bật hoặc tắt cho đoạn đang đứng', icon: CaseSensitive, color: 'text-amber-300', run: onDropCap },
    { label: 'Thuật ngữ', about: 'Gắn chữ bôi đen với Glossary', icon: BookOpen, color: 'text-emerald-300', run: onGlossary },
  ];

  return (
    <div className="pointer-events-none flex justify-center px-3">
      <div ref={root} className="pointer-events-auto relative flex max-w-full justify-center">
        {open && !field && !picking && (
          <div role="group" aria-label="Các khối của Lenote"
            className={`absolute bottom-full mb-2 grid max-h-[min(26rem,60vh)] w-[min(31rem,calc(100vw-3rem))] grid-cols-2 gap-0.5 overflow-y-auto p-1.5 ${BAR}`}>
            {blocks.map(b => (
              <button key={b.label} type="button" onMouseDown={e => e.preventDefault()} onClick={() => { setOpen(false); b.run(); }}
                className="flex items-start gap-2.5 rounded-lg px-2.5 py-2 text-left outline-none transition-colors hover:bg-white/10 focus-visible:bg-white/15">
                <b.icon className={`mt-0.5 h-4 w-4 shrink-0 ${b.color}`} />
                <span className="min-w-0">
                  <span className="block text-[13px] font-medium leading-5 text-white">{b.label}</span>
                  <span className="block text-xs leading-4 text-zinc-400">{b.about}</span>
                </span>
              </button>
            ))}
          </div>
        )}
        <div className={`no-scrollbar max-w-full overflow-x-auto whitespace-nowrap ${BAR}`}>
        {field ? (
          <UrlPrompt kind={field.kind} busy={field.busy} value={field.value} onChange={field.onChange} onSubmit={field.onSubmit}
            onClose={field.onClose} removeLabel={field.removable ? 'Bỏ link' : undefined} />
        ) : picking ? (
          <div className="flex items-center p-0.5" role="toolbar" aria-label="Chọn loại hộp ghi chú">
            <Tool label="Quay lại" onClick={() => setPicking(false)}><ArrowLeft className="h-4 w-4" /></Tool>
            <Sep />
            {CALLOUTS.map(c => (
              <Chip key={c.type} label={c.label} onClick={() => { setPicking(false); onCallout(c.type); }}><c.icon className={`h-4 w-4 ${c.color}`} /></Chip>
            ))}
          </div>
        ) : (
          <div className="flex items-center p-0.5" role="toolbar" aria-label="Khối của Lenote">
            {blocks.filter(b => b.often).map(b => (
              <span key={b.label} className={b.often === 'wide' ? 'hidden sm:inline-flex' : 'inline-flex'}>
                <Chip label={b.label} title={b.about} onClick={() => { setOpen(false); b.run(); }}><b.icon className={`h-4 w-4 ${b.color}`} /></Chip>
              </span>
            ))}
            <Sep />
            <button type="button" aria-expanded={open} onMouseDown={e => e.preventDefault()} onClick={() => setOpen(o => !o)}
              className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-[13px] font-medium transition-colors ${open ? 'bg-white/15 text-white' : 'text-zinc-200 hover:bg-white/10 hover:text-white'}`}>
              <Plus className={`h-4 w-4 transition-transform ${open ? 'rotate-45' : ''}`} /> Thêm
            </button>
          </div>
        )}
        </div>
      </div>
    </div>
  );
}
