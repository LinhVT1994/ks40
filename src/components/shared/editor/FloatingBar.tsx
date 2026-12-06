'use client';

import React, { useState } from 'react';
import {
  AlertTriangle, ArrowLeft, BookOpen, CaseSensitive, Check, ChevronsDownUp, Flame, GalleryHorizontal, Info, Lightbulb,
  Link2, ShieldAlert, X, Youtube,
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
export function Chip({ label, title, iconOnlyOnMobile, onClick, children }: { label: string; title?: string; iconOnlyOnMobile?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" title={title ?? label} aria-label={iconOnlyOnMobile ? label : undefined} onMouseDown={e => e.preventDefault()} onClick={onClick}
      className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-[13px] font-medium text-zinc-200 transition-colors hover:bg-white/10 hover:text-white">
      {children} {iconOnlyOnMobile ? <span className="hidden sm:inline">{label}</span> : label}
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
export function UrlPrompt({ kind, value, onChange, onSubmit, onClose, removeLabel }: {
  kind: 'link' | 'video' | 'glossary';
  value: string;
  onChange: (v: string) => void;
  onSubmit: () => void;
  onClose: () => void;
  /** Shown on the submit button when the field is empty (e.g. "Bỏ link"). */
  removeLabel?: string;
}) {
  return (
    <form onSubmit={e => { e.preventDefault(); onSubmit(); }} className="flex items-center gap-1 p-1">
      {kind === 'link' ? <Link2 className="ml-1.5 h-4 w-4 shrink-0 text-zinc-400" />
        : kind === 'glossary' ? <BookOpen className="ml-1.5 h-4 w-4 shrink-0 text-primary" />
        : <Youtube className="ml-1.5 h-4 w-4 shrink-0 text-rose-400" />}
      <input autoFocus value={value} onChange={e => onChange(e.target.value)}
        onKeyDown={e => { if (e.key === 'Escape') { e.preventDefault(); onClose(); } }}
        placeholder={kind === 'link' ? 'Dán đường link…' : kind === 'glossary' ? 'Mã thuật ngữ, ví dụ api-gateway' : 'Dán link YouTube hoặc Vimeo…'}
        aria-label={kind === 'link' ? 'Đường link' : kind === 'glossary' ? 'Mã thuật ngữ' : 'Link video'}
        className="w-56 min-w-0 bg-transparent px-1.5 py-1 text-sm text-white placeholder:text-zinc-500 outline-none sm:w-72" />
      <button type="submit" className="inline-flex h-7 items-center gap-1 rounded-lg bg-white px-2.5 text-xs font-semibold text-zinc-900 hover:bg-zinc-200">
        {removeLabel && !value.trim() ? removeLabel : <><Check className="h-3.5 w-3.5" /> Xong</>}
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
 * a drop cap and a link to a glossary term. The glossary field opens in the bar itself.
 */
export function LenoteBar({ glossary, onCallout, onDetails, onCarousel, onDropCap, onGlossary }: {
  glossary: null | { value: string; onChange: (v: string) => void; onSubmit: () => void; onClose: () => void; removable: boolean };
  onCallout: (type: CalloutType) => void;
  onDetails: () => void;
  onCarousel: () => void;
  onDropCap: () => void;
  onGlossary: () => void;
}) {
  const [picking, setPicking] = useState(false);
  return (
    <div className="pointer-events-none flex justify-center px-3">
      <div className={`no-scrollbar pointer-events-auto max-w-full overflow-x-auto whitespace-nowrap ${BAR}`}>
        {glossary ? (
          <UrlPrompt kind="glossary" value={glossary.value} onChange={glossary.onChange} onSubmit={glossary.onSubmit}
            onClose={glossary.onClose} removeLabel={glossary.removable ? 'Bỏ link' : undefined} />
        ) : picking ? (
          <div className="flex items-center gap-0.5 p-1" role="toolbar" aria-label="Chọn loại hộp ghi chú">
            <Tool label="Quay lại" onClick={() => setPicking(false)}><ArrowLeft className="h-4 w-4" /></Tool>
            <Sep />
            {CALLOUTS.map(c => (
              <Chip key={c.type} label={c.label} onClick={() => { setPicking(false); onCallout(c.type); }}><c.icon className={`h-4 w-4 ${c.color}`} /></Chip>
            ))}
          </div>
        ) : (
          <div className="flex items-center gap-0.5 p-1" role="toolbar" aria-label="Khối của Lenote">
            <Chip label="Ghi chú" iconOnlyOnMobile title="Hộp ghi chú: thông tin, mẹo, lưu ý… (bôi đen để đưa đoạn đã viết vào hộp)" onClick={() => setPicking(true)}><Info className="h-4 w-4 text-blue-300" /></Chip>
            <Chip label="Thu gọn" iconOnlyOnMobile title="Phần thu gọn, người đọc bấm để mở" onClick={onDetails}><ChevronsDownUp className="h-4 w-4 text-zinc-300" /></Chip>
            <Chip label="Băng chuyền ảnh" iconOnlyOnMobile title="Chọn nhiều ảnh, hiện thành băng chuyền" onClick={onCarousel}><GalleryHorizontal className="h-4 w-4 text-violet-300" /></Chip>
            <Chip label="Chữ đầu lớn" iconOnlyOnMobile title="Chữ cái đầu đoạn in lớn (bật/tắt cho đoạn đang đứng)" onClick={onDropCap}><CaseSensitive className="h-4 w-4 text-amber-300" /></Chip>
            <Chip label="Thuật ngữ" iconOnlyOnMobile title="Liên kết chữ đã bôi đen tới một thuật ngữ trong Glossary" onClick={onGlossary}><BookOpen className="h-4 w-4 text-emerald-300" /></Chip>
          </div>
        )}
      </div>
    </div>
  );
}
