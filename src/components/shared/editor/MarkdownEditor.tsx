'use client';

import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  Bold, Italic, Strikethrough, Link2, List, ListOrdered, ListChecks, Quote, Code, Code2, Minus, Image as ImageIcon,
  Youtube, Table as TableIcon, Loader2, Plus, Heading1, Heading2, Heading3, Heading4, Film,
} from 'lucide-react';
import { slugify } from '@/lib/slugify';
import { ASK_TEMPLATE, COLUMNS_TEMPLATE, STEPS_TEMPLATE, TABS_TEMPLATE, WHEN_BODY, inSections, imagesBlock, linkCardBlock, quoted, whenTemplate } from '@/lib/lenote-markdown';
import { requestLinkCard } from '@/lib/request-link-card';
import { VIDEO_ACCEPT, isVideoFile, videoBlock } from '@/lib/upload-video';
import { toast } from 'sonner';
import { BAR, CALLOUT_TEMPLATE, DETAILS_TEMPLATE, LenoteBar, PlusButton, Sep, Tool, UrlPrompt } from './FloatingBar';

/*
 * The Markdown editor: a plain textarea with the same floating controls as the visual editor (Dropbox Paper
 * style). Select text for the formatting bar; an empty line gets a "+" for images, video, tables and blocks.
 */

type Props = {
  value: string;
  onChange: (markdown: string) => void;
  /** Uploads an image and returns its URL. */
  uploadImage: (file: File) => Promise<string>;
  /** YouTube / Vimeo page URL → embed URL, or null when not supported. */
  toEmbedUrl: (url: string) => string | null;
  /** Uploads a video file (reporting progress 0–1) and returns its URL; without it there is no video upload. */
  uploadVideo?: (file: File, onProgress: (p: number) => void) => Promise<string>;
  /** Centre the text in a reading-width column (when the editor has the whole width). */
  centered?: boolean;
  className?: string;
};

/** Where the floating controls go, in px from the editor's top left, and the range they act on. */
type Menu =
  | { kind: 'format'; top: number; left: number; below: boolean; start: number; end: number }
  | { kind: 'insert'; top: number; left: number; start: number; end: number };

const HEADING = /^#{1,6}\s+/;

const LIST = /^(\s*)([-*+]\s+\[[ xX]\]\s+|[-*+]\s+|\d+\.\s+|>\s?)/;

/** The line(s) a selection covers: [start of first line, end of last line]. */
function lineRange(text: string, start: number, end: number): [number, number] {
  const a = text.lastIndexOf('\n', start - 1) + 1;
  const nl = text.indexOf('\n', end > start && text[end - 1] === '\n' ? end - 1 : end);
  return [a, nl === -1 ? text.length : nl];
}

/** The caret's position inside a textarea at `pos`, measured with a mirror element that copies its text layout. */
function caretAt(ta: HTMLTextAreaElement, pos: number) {
  const cs = getComputedStyle(ta);
  const mirror = document.createElement('div');
  for (const p of ['fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'lineHeight', 'letterSpacing', 'wordSpacing',
    'textTransform', 'textIndent', 'tabSize', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft'] as const) {
    mirror.style[p] = cs[p];
  }
  Object.assign(mirror.style, {
    position: 'absolute', visibility: 'hidden', top: '0', left: '-9999px', boxSizing: 'border-box', border: '0',
    width: `${ta.clientWidth}px`, whiteSpace: 'pre-wrap', overflowWrap: 'break-word',
  });
  mirror.textContent = ta.value.slice(0, pos);
  const mark = document.createElement('span');
  mark.textContent = ta.value.slice(pos, pos + 1) || '.';
  mirror.appendChild(mark);
  document.body.appendChild(mirror);
  const top = mark.offsetTop, left = mark.offsetLeft, height = parseFloat(cs.lineHeight) || mark.offsetHeight;
  mirror.remove();
  return { top: ta.offsetTop + top - ta.scrollTop, left: ta.offsetLeft + left, height, textLeft: ta.offsetLeft + parseFloat(cs.paddingLeft) };
}

export default function MarkdownEditor({ value, onChange, uploadImage, toEmbedUrl, uploadVideo, centered, className }: Props) {
  const taRef = useRef<HTMLTextAreaElement>(null);
  const videoRef = useRef<HTMLInputElement>(null);
  // A video takes a while to upload and the writer keeps typing: its block is swapped in on the latest text.
  const latest = useRef(value);
  useEffect(() => { latest.current = value; }, [value]);
  const [videoProgress, setVideoProgress] = useState<number | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [menu, setMenu] = useState<Menu | null>(null);
  const [insertOpen, setInsertOpen] = useState(false);
  const [prompt, setPrompt] = useState<null | { kind: 'link' | 'video' | 'glossary' | 'card'; start: number; end: number }>(null);
  const carouselRef = useRef<HTMLInputElement>(null);
  /** What the images picked next become. */
  const manyAs = useRef<'CAROUSEL' | 'COLUMNS'>('CAROUSEL');
  const [promptValue, setPromptValue] = useState('');
  const [cardBusy, setCardBusy] = useState(false);
  const [uploading, setUploading] = useState(false);

  // Where the caret goes once an edit made from code has been rendered (before the next key is handled,
  // so fast typing after Enter or a shortcut lands in the right place).
  const pendingSelection = useRef<[number, number] | null>(null);
  useLayoutEffect(() => {
    const ta = taRef.current, sel = pendingSelection.current;
    if (!ta || !sel) return;
    pendingSelection.current = null;
    ta.focus({ preventScroll: true });
    ta.setSelectionRange(sel[0], sel[1]);
  }, [value]);

  /** Set the text and the selection. */
  const edit = useCallback((next: string, a: number, b = a) => {
    pendingSelection.current = [a, b];
    onChange(next);
  }, [onChange]);

  /** Put the floating controls where the selection is, or hide them. */
  const place = useCallback(() => {
    const ta = taRef.current, box = boxRef.current;
    if (!ta || !box || document.activeElement !== ta) {
      // Keep the menus while the writer is typing in one of them.
      if (!box?.contains(document.activeElement)) { setMenu(null); setInsertOpen(false); }
      return;
    }
    const { selectionStart: start, selectionEnd: end, value: text } = ta;
    if (start !== end) {
      const a = caretAt(ta, start);
      const below = a.top < 52;
      const b = below ? caretAt(ta, end) : a;
      setMenu({
        kind: 'format', below, start, end,
        top: below ? b.top + b.height + 8 : a.top - 8,
        left: Math.max(8, Math.min(a.left - 12, box.clientWidth - 440)),
      });
      setInsertOpen(false);
      return;
    }
    const [ls, le] = lineRange(text, start, start);
    if (ls === le) {
      const c = caretAt(ta, start);
      setMenu({ kind: 'insert', top: c.top + c.height / 2, left: c.textLeft, start, end });
    } else {
      setMenu(null);
      setInsertOpen(false);
    }
  }, []);

  useEffect(() => {
    // A selection set from code (or by the keyboard) does not always reach React's onSelect.
    const onSel = () => { if (document.activeElement === taRef.current) place(); };
    window.addEventListener('resize', place);
    document.addEventListener('selectionchange', onSel);
    return () => { window.removeEventListener('resize', place); document.removeEventListener('selectionchange', onSel); };
  }, [place]);

  /* ---------- edits ---------- */

  /** Replace [start, end) with `text`, then select [a, b) relative to `start`. */
  const replace = (start: number, end: number, text: string, a = text.length, b = a) =>
    edit(value.slice(0, start) + text + value.slice(end), start + a, start + b);

  const sel = () => {
    const ta = taRef.current;
    return ta ? { start: ta.selectionStart, end: ta.selectionEnd } : { start: value.length, end: value.length };
  };

  /** Wrap the selection in `mark` (**, _, ~~, `), or unwrap it when it already is. Keeps the text selected. */
  const toggleWrap = (mark: string) => {
    const { start, end } = sel();
    const inner = value.slice(start, end);
    const n = mark.length;
    if (value.slice(start - n, start) === mark && value.slice(end, end + n) === mark) {
      edit(value.slice(0, start - n) + inner + value.slice(end + n), start - n, end - n);
    } else if (inner.length > 2 * n && inner.startsWith(mark) && inner.endsWith(mark)) {
      replace(start, end, inner.slice(n, -n), 0, inner.length - 2 * n);
    } else {
      const body = inner || 'chữ';
      replace(start, end, mark + body + mark, n, n + body.length);
    }
  };

  /** Make the selected lines headings of `level`, or plain text when they already are. */
  const toggleHeading = (level: number) => {
    const { start, end } = sel();
    const [a, b] = lineRange(value, start, end);
    const prefix = '#'.repeat(level) + ' ';
    const lines = value.slice(a, b).split('\n');
    const all = lines.every(l => l.startsWith(prefix));
    const out = lines.map(l => (all ? l.slice(prefix.length) : prefix + l.replace(HEADING, ''))).join('\n');
    replace(a, b, out, 0, out.length);
  };

  /** Turn the selected lines into a list or quote of `kind`, or back into text when they already are one. */
  const toggleLines = (kind: 'bullet' | 'ordered' | 'task' | 'quote') => {
    const { start, end } = sel();
    const [a, b] = lineRange(value, start, end);
    const lines = value.slice(a, b).split('\n');
    const marker = (i: number) => (kind === 'bullet' ? '- ' : kind === 'ordered' ? `${i + 1}. ` : kind === 'task' ? '- [ ] ' : '> ');
    const is = (l: string) => {
      const m = l.match(LIST);
      if (!m) return false;
      const mk = m[2];
      return kind === 'quote' ? mk.startsWith('>') : kind === 'ordered' ? /^\d/.test(mk) : kind === 'task' ? /\[/.test(mk) : /^[-*+]\s+$/.test(mk);
    };
    const all = lines.filter(l => l.trim()).every(is);
    let i = 0;
    const out = lines.map(l => {
      if (!l.trim()) return l;
      const bare = l.replace(LIST, '$1');
      return all ? bare : bare.replace(/^(\s*)/, `$1${marker(i++)}`);
    }).join('\n');
    replace(a, b, out, 0, out.length);
  };

  /** Insert a block on the current (empty) line, with blank lines around it, and select `pick` inside it. */
  const insertBlock = (block: string, pick?: [number, number]) => {
    let { start, end } = sel();
    // From the bottom bar the caret can be inside text: put the block under that line rather than split it.
    const [ls, le] = lineRange(value, start, end);
    if (value.slice(ls, le).trim()) start = end = le;
    if (inSections(value, ls)) {
      const next = value.slice(end).match(/^\n( {0,3}>.*)/)?.[1];
      // Each line gains "> ", so what is selected inside the block moves along.
      const shift = (n: number) => n + 2 * block.slice(0, n).split('\n').length;
      const [a, b] = pick ?? [block.length, block.length];
      replace(start, end, `\n>\n${quoted(block)}${next && next.trim() !== '>' ? '\n>' : ''}`, 3 + shift(a), 3 + shift(b));
      setInsertOpen(false);
      return;
    }
    const before = value.slice(0, start), after = value.slice(end);
    const lead = !before || before.endsWith('\n\n') ? '' : before.endsWith('\n') ? '\n' : '\n\n';
    const trail = after.startsWith('\n\n') ? '' : after.startsWith('\n') ? '\n' : after ? '\n\n' : '\n';
    const [a, b] = pick ?? [block.length, block.length];
    replace(start, end, lead + block + trail, lead.length + a, lead.length + b);
    setInsertOpen(false);
  };

  /** Insert a block under the line at `pos` of the latest text: the writer may have typed while we waited. */
  const insertUnderLine = (block: string, pos: number) => {
    const text = latest.current;
    const [, at] = lineRange(text, Math.min(pos, text.length), Math.min(pos, text.length));
    if (inSections(text, at)) {
      const add = `\n>\n${quoted(block)}${/^\n {0,3}> *\S/.test(text.slice(at)) ? '\n>' : ''}`;
      edit(text.slice(0, at) + add + text.slice(at), at + add.length);
      return;
    }
    const before = text.slice(0, at).trimEnd(), after = text.slice(at).trimStart();
    const head = `${before ? `${before}\n\n` : ''}${block}\n`;
    edit(after ? `${head}\n${after}` : head, head.length);
  };

  /** A callout of `type`: around the selected lines, or a new one under the caret's line. */
  const insertCallout = (type: string) => {
    const { start, end } = sel();
    if (start !== end) {
      const [a, b] = lineRange(value, start, end);
      const out = [`> [!${type}]`, ...value.slice(a, b).split('\n').map(l => (l ? `> ${l}` : '>'))].join('\n');
      replace(a, b, out, 0, out.length);
      return;
    }
    insertBlock(CALLOUT_TEMPLATE(type), [type.length + 8, type.length + 16]);
  };

  /** `[!DROP-CAP]` on the caret's paragraph (or a new one), off again when it is already there. */
  const toggleDropCap = () => {
    const { start, end } = sel();
    const [a, b] = lineRange(value, start, end);
    const line = value.slice(a, b);
    if (!line.trim()) { insertBlock('[!DROP-CAP] '); return; }
    const tag = /^\[!DROP-CAP\]\s*/i;
    const next = tag.test(line) ? line.replace(tag, '') : `[!DROP-CAP] ${line}`;
    replace(a, b, next, next.length);
  };

  /** Several images in one `> [!CAROUSEL]` block. */
  const insertCarousel = async (files: File[]) => {
    const images = files.filter(f => f.type.startsWith('image/'));
    if (!images.length) return;
    const at = sel();
    setUploading(true);
    try {
      const urls = await Promise.all(images.map(f => uploadImage(f)));
      const ta = taRef.current;
      ta?.focus();
      ta?.setSelectionRange(at.start, at.end);
      insertBlock(imagesBlock(manyAs.current, urls.map((url, i) => ({ name: images[i].name, url }))));
    } catch (err) {
      toast.error(err instanceof Error && err.message ? err.message : 'Lỗi khi tải ảnh lên');
    } finally {
      setUploading(false);
    }
  };

  const insertImage = async (file: File) => {
    if (!file.type.startsWith('image/')) return;
    const at = sel();
    setUploading(true);
    try {
      const url = await uploadImage(file);
      const alt = file.name.replace(/\.[a-z0-9]+$/i, '').replace(/[[\]]/g, '') || 'ảnh';
      const ta = taRef.current;
      ta?.focus();
      ta?.setSelectionRange(at.start, at.end);
      insertBlock(`![${alt}](${url})`);
    } catch (err) {
      toast.error(err instanceof Error && err.message ? err.message : 'Lỗi khi tải ảnh lên');
    } finally {
      setUploading(false);
    }
  };

  /** Upload a video: a placeholder goes where the caret is at once, and becomes the video when the upload is done. */
  const insertVideo = async (file: File) => {
    if (!uploadVideo || !isVideoFile(file)) return;
    if (videoProgress !== null) { toast.error('Đang tải một video khác, chờ xong rồi thêm nhé.'); return; }
    const token = `<!-- đang tải video ${Date.now().toString(36)} -->`;
    const at = sel();
    const ta = taRef.current;
    ta?.focus();
    ta?.setSelectionRange(at.start, at.end);
    insertBlock(token);
    setVideoProgress(0);
    try {
      const url = await uploadVideo(file, setVideoProgress);
      const text = latest.current;
      // The placeholder was deleted meanwhile: the video goes at the end rather than nowhere.
      onChange(text.includes(token) ? text.replace(token, videoBlock(url)) : `${text.trimEnd()}\n\n${videoBlock(url)}\n`);
    } catch (err) {
      // The upload failed: take the placeholder out again, with the blank line before it.
      const text = latest.current;
      onChange(text.includes(`\n\n${token}`) ? text.replace(`\n\n${token}`, '') : text.replace(token, ''));
      toast.error(err instanceof Error && err.message ? err.message : 'Lỗi khi tải video lên');
    } finally {
      setVideoProgress(null);
    }
  };

  /* ---------- link / video ---------- */

  const openPrompt = (kind: 'link' | 'video' | 'glossary' | 'card') => {
    const { start, end } = sel();
    if (kind === 'glossary') {
      const m = linkAround(value, start, end);
      const glossary = m?.url.startsWith('glossary:') ? m : null;
      setPrompt({ kind, start: glossary?.start ?? start, end: glossary?.end ?? end });
      setPromptValue(glossary ? glossary.url.slice('glossary:'.length) : slugify(value.slice(start, end)));
      return;
    }
    // An existing [text](url) around the caret is edited in place.
    const m = kind === 'link' ? linkAround(value, start, end) : null;
    if (kind === 'link' && start === end && !m) {
      // Nothing selected, so no bar to type the URL in: insert [văn bản](url) with "url" selected.
      replace(start, end, '[văn bản](url)', 11, 14);
      return;
    }
    setPrompt({ kind, start: m?.start ?? start, end: m?.end ?? end });
    setPromptValue(m?.url ?? '');
  };

  const closePrompt = (refocus = true) => {
    const p = prompt;
    setPrompt(null);
    setPromptValue('');
    if (refocus && p) {
      const ta = taRef.current;
      ta?.focus();
      ta?.setSelectionRange(p.start, p.end);
    }
  };

  const applyPrompt = async () => {
    if (!prompt) return;
    const v = promptValue.trim();
    const { start, end } = prompt;
    if (prompt.kind === 'card') {
      if (!v || cardBusy) return;
      setCardBusy(true);
      try {
        const { card, found } = await requestLinkCard(v);
        insertUnderLine(linkCardBlock(card), end);
        if (!found) toast.info('Không đọc được trang này nên thẻ chỉ có link. Bạn sửa tiêu đề và mô tả nhé.');
      } catch (err) {
        toast.error(err instanceof Error && err.message ? err.message : 'Không tạo được thẻ link');
        return;
      } finally {
        setCardBusy(false);
      }
      setPrompt(null);
      setPromptValue('');
      return;
    }
    if (prompt.kind === 'glossary') {
      const m = linkAround(value, start, end);
      const text = m ? m.text : value.slice(start, end) || v;
      const slug = slugify(v);
      if (!v) { if (m) replace(start, end, text, 0, text.length); }
      else { const md = `[${text}](glossary:${slug})`; replace(start, end, md, md.length); }
    } else if (prompt.kind === 'link') {
      const m = linkAround(value, start, end);
      const text = m ? m.text : value.slice(start, end) || v;
      if (!v) {
        if (m) replace(start, end, text, 0, text.length);
      } else {
        const href = /^[a-z]+:/i.test(v) || v.startsWith('/') || v.startsWith('#') ? v : `https://${v}`;
        const md = `[${text}](${href})`;
        replace(start, end, md, md.length);
      }
    } else {
      const embed = toEmbedUrl(v);
      if (!embed) { toast.error('Chỉ hỗ trợ link YouTube hoặc Vimeo'); return; }
      const ta = taRef.current;
      ta?.focus();
      ta?.setSelectionRange(start, end);
      insertBlock(`<iframe src="${embed}" width="100%" style="aspect-ratio:16/9;border:0;border-radius:12px" allowfullscreen></iframe>`);
    }
    setPrompt(null);
    setPromptValue('');
  };

  /* ---------- keyboard, paste, drop ---------- */

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    const mod = e.metaKey || e.ctrlKey;
    const key = e.key.toLowerCase();
    if (mod && !e.shiftKey && !e.altKey) {
      if (key === 'b') { e.preventDefault(); toggleWrap('**'); return; }
      if (key === 'i') { e.preventDefault(); toggleWrap('_'); return; }
      if (key === 'e') { e.preventDefault(); toggleWrap('`'); return; }
      if (key === 'k') { e.preventDefault(); openPrompt('link'); return; }
    }
    if (e.key === 'Escape' && insertOpen) { e.preventDefault(); setInsertOpen(false); return; }
    const ta = e.currentTarget;
    if (e.key === 'Tab' && !mod) {
      e.preventDefault();
      replace(ta.selectionStart, ta.selectionEnd, '  ');
      return;
    }
    if (e.key === 'Enter' && !e.shiftKey && !mod && ta.selectionStart === ta.selectionEnd && !e.nativeEvent.isComposing) {
      const pos = ta.selectionStart;
      const lineStart = value.lastIndexOf('\n', pos - 1) + 1;
      const line = value.substring(lineStart, pos);
      const m = line.match(/^(\s*)([-*+]|(\d+)\.)\s+(\[[ xX]\]\s+)?(.*)$/);
      if (!m) return;
      e.preventDefault();
      const [, indent, bullet, num, task, rest] = m;
      if (!rest.trim()) {
        // An empty item ends the list.
        edit(value.substring(0, lineStart) + value.substring(pos), lineStart);
        return;
      }
      const marker = num ? `${Number(num) + 1}.` : bullet;
      replace(pos, pos, `\n${indent}${marker} ${task ? '[ ] ' : ''}`);
    }
  };

  const imageIn = (files: FileList | undefined | null) => Array.from(files ?? []).find(f => f.type.startsWith('image/'));
  const videoIn = (files: FileList | undefined | null) => (uploadVideo ? Array.from(files ?? []).find(isVideoFile) : undefined);

  /* ---------- render ---------- */

  const lineState = (() => {
    if (menu?.kind !== 'format') return null;
    const [a] = lineRange(value, menu.start, menu.end);
    const line = value.slice(a, value.indexOf('\n', a) === -1 ? undefined : value.indexOf('\n', a));
    const around = (mk: string) => value.slice(menu.start - mk.length, menu.start) === mk && value.slice(menu.end, menu.end + mk.length) === mk;
    return {
      heading: line.match(/^(#{1,6})\s/)?.[1].length ?? 0,
      bold: around('**'), italic: around('_') || (around('*') && !around('**')), strike: around('~~'), code: around('`'),
      link: !!linkAround(value, menu.start, menu.end) && !linkAround(value, menu.start, menu.end)?.url.startsWith('glossary:'),
      glossary: !!linkAround(value, menu.start, menu.end)?.url.startsWith('glossary:'),
      bullet: /^\s*[-*+]\s+(?!\[)/.test(line), ordered: /^\s*\d+\.\s/.test(line), task: /^\s*[-*+]\s+\[[ xX]\]/.test(line), quote: /^\s*>/.test(line),
    };
  })();

  return (
    <div ref={boxRef} className={`relative min-h-0 ${className ?? ''}`}>
      <textarea
        ref={taRef}
        value={value}
        onChange={e => onChange(e.target.value)}
        onKeyDown={onKeyDown}
        onSelect={place}
        onScroll={place}
        onFocus={place}
        onBlur={() => requestAnimationFrame(place)}
        onPaste={e => { const f = imageIn(e.clipboardData.files); if (f) { e.preventDefault(); insertImage(f); } }}
        onDrop={e => {
          const f = imageIn(e.dataTransfer.files);
          if (f) { e.preventDefault(); insertImage(f); return; }
          const v = videoIn(e.dataTransfer.files);
          if (v) { e.preventDefault(); insertVideo(v); }
        }}
        aria-label="Nội dung bài viết (Markdown)"
        spellCheck={false}
        placeholder={'Bắt đầu viết bằng Markdown…\n\n## Tiêu đề mục\nĐoạn văn, **in đậm**, _nghiêng_, [link](https://…)\n- Danh sách (Enter để thêm dòng)\n\nBôi đen chữ để định dạng, bấm + ở dòng trống để chèn ảnh, video, bảng.'}
        className={`block h-full w-full resize-none bg-transparent px-10 pb-28 pt-16 text-[15px] leading-[1.8] text-zinc-800 outline-none placeholder:text-zinc-400 scrollbar-thin scrollbar-thumb-zinc-200 md:px-14 md:pt-20 md:text-base dark:text-slate-200 dark:scrollbar-thumb-white/5 ${centered ? 'mx-auto max-w-3xl' : ''}`}
      />

      {/* Formatting, over the selection */}
      {menu?.kind === 'format' && lineState && (
        <div className={`no-scrollbar absolute z-20 max-w-[calc(100%-16px)] overflow-x-auto whitespace-nowrap animate-in fade-in duration-100 ${BAR} ${menu.below ? '' : '-translate-y-full'}`}
          style={{ top: menu.top, left: menu.left }}>
          {prompt?.kind === 'link' ? (
            <UrlPrompt kind="link" value={promptValue} onChange={setPromptValue} onSubmit={applyPrompt} onClose={() => closePrompt()}
              removeLabel={lineState.link ? 'Bỏ link' : undefined} />
          ) : (
            <div className="flex items-center p-0.5" role="toolbar" aria-label="Định dạng">
              <Tool label="Tiêu đề 1 (H1)" on={lineState.heading === 1} onClick={() => toggleHeading(1)}><Heading1 className="h-4 w-4" /></Tool>
              <Tool label="Tiêu đề 2 (H2)" on={lineState.heading === 2} onClick={() => toggleHeading(2)}><Heading2 className="h-4 w-4" /></Tool>
              <Tool label="Tiêu đề 3 (H3)" on={lineState.heading === 3} onClick={() => toggleHeading(3)}><Heading3 className="h-4 w-4" /></Tool>
              <Tool label="Tiêu đề 4 (H4)" on={lineState.heading === 4} onClick={() => toggleHeading(4)}><Heading4 className="h-4 w-4" /></Tool>
              <Sep />
              <Tool label="In đậm (⌘B)" on={lineState.bold} onClick={() => toggleWrap('**')}><Bold className="h-4 w-4" /></Tool>
              <Tool label="In nghiêng (⌘I)" on={lineState.italic} onClick={() => toggleWrap('_')}><Italic className="h-4 w-4" /></Tool>
              <Tool label="Gạch ngang" on={lineState.strike} onClick={() => toggleWrap('~~')}><Strikethrough className="h-4 w-4" /></Tool>
              <Tool label="Chèn hoặc sửa link (⌘K)" on={lineState.link} onClick={() => openPrompt('link')}><Link2 className="h-4 w-4" /></Tool>
              <Sep />
              <Tool label="Danh sách" on={lineState.bullet} onClick={() => toggleLines('bullet')}><List className="h-4 w-4" /></Tool>
              <Tool label="Danh sách đánh số" on={lineState.ordered} onClick={() => toggleLines('ordered')}><ListOrdered className="h-4 w-4" /></Tool>
              <Tool label="Danh sách việc cần làm" on={lineState.task} onClick={() => toggleLines('task')}><ListChecks className="h-4 w-4" /></Tool>
              <Tool label="Trích dẫn" on={lineState.quote} onClick={() => toggleLines('quote')}><Quote className="h-4 w-4" /></Tool>
              <Tool label="Code (⌘E)" on={lineState.code} onClick={() => toggleWrap('`')}><Code className="h-4 w-4" /></Tool>
            </div>
          )}
        </div>
      )}

      {/* "+" on an empty line */}
      {menu?.kind === 'insert' && (
        <div className="absolute z-20 -translate-x-full -translate-y-1/2 pr-2.5" style={{ top: menu.top, left: menu.left }} data-insert-menu>
          <div className="relative">
            <PlusButton open={insertOpen} busy={uploading} icon={<Plus className="h-4 w-4" />}
              onClick={() => { setInsertOpen(o => !o); setPrompt(null); }} />
            {insertOpen && (
              <div className={`absolute left-full top-1/2 ml-3 -translate-y-1/2 whitespace-nowrap animate-in fade-in slide-in-from-left-1 duration-150 ${BAR}`}>
                {prompt?.kind === 'video' ? (
                  <UrlPrompt kind="video" value={promptValue} onChange={setPromptValue} onSubmit={applyPrompt} onClose={() => closePrompt()} />
                ) : (
                  <div className="flex items-center p-0.5" role="toolbar" aria-label="Chèn">
                    <Tool label="Ảnh (hoặc dán, kéo thả ảnh vào bài)" onClick={() => fileRef.current?.click()}><ImageIcon className="h-4 w-4" /></Tool>
                    {uploadVideo && <Tool label="Tải video lên (MP4, MOV, WebM, tối đa 200MB)" onClick={() => videoRef.current?.click()}><Film className="h-4 w-4" /></Tool>}
                    <Tool label="Video YouTube / Vimeo" onClick={() => openPrompt('video')}><Youtube className="h-4 w-4" /></Tool>
                    <Tool label="Bảng" onClick={() => insertBlock('| Cột 1 | Cột 2 | Cột 3 |\n| --- | --- | --- |\n|  |  |  |\n|  |  |  |', [2, 7])}><TableIcon className="h-4 w-4" /></Tool>
                    <Tool label="Khối code" onClick={() => insertBlock('```\n\n```', [4, 4])}><Code2 className="h-4 w-4" /></Tool>
                    <Tool label="Danh sách việc cần làm" onClick={() => insertBlock('- [ ] ', [6, 6])}><ListChecks className="h-4 w-4" /></Tool>
                    <Tool label="Trích dẫn" onClick={() => insertBlock('> ', [2, 2])}><Quote className="h-4 w-4" /></Tool>
                    <Tool label="Đường kẻ ngang" onClick={() => insertBlock('---')}><Minus className="h-4 w-4" /></Tool>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      <input ref={fileRef} type="file" accept="image/*" className="hidden"
        onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) insertImage(f); }} />
      <input ref={carouselRef} type="file" accept="image/*" multiple className="hidden"
        onChange={e => { const fs = Array.from(e.target.files ?? []); e.target.value = ''; insertCarousel(fs); }} />
      <input ref={videoRef} type="file" accept={VIDEO_ACCEPT} className="hidden"
        onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) insertVideo(f); }} />

      {/* Lenote's own blocks (see MarkdownViewer), always at hand at the bottom */}
      <div className="absolute inset-x-0 bottom-4 z-20">
        <LenoteBar
          field={prompt?.kind === 'glossary' || prompt?.kind === 'card' ? {
            kind: prompt.kind, busy: cardBusy,
            value: promptValue, onChange: setPromptValue, onSubmit: applyPrompt, onClose: () => closePrompt(),
            removable: prompt.kind === 'glossary' && !!linkAround(value, prompt.start, prompt.end)?.url.startsWith('glossary:'),
          } : null}
          onCallout={insertCallout}
          onDetails={() => insertBlock(DETAILS_TEMPLATE, [15, 35])}
          onCarousel={() => { manyAs.current = 'CAROUSEL'; carouselRef.current?.click(); }}
          onPhotos={() => { manyAs.current = 'COLUMNS'; carouselRef.current?.click(); }}
          onColumns={() => insertBlock(COLUMNS_TEMPLATE, pickIn(COLUMNS_TEMPLATE, 'Nội dung cột 1'))}
          onDropCap={toggleDropCap}
          onGlossary={() => openPrompt('glossary')}
          onTabs={() => insertBlock(TABS_TEMPLATE, pickIn(TABS_TEMPLATE, 'Bạn muốn dùng AI nào?'))}
          onSteps={() => insertBlock(STEPS_TEMPLATE, pickIn(STEPS_TEMPLATE, 'Các bước thực hiện'))}
          onAsk={() => insertBlock(ASK_TEMPLATE, pickIn(ASK_TEMPLATE, 'Bạn dùng máy gì?'))}
          onWhen={() => { const block = whenTemplate(value); insertBlock(block, pickIn(block, WHEN_BODY)); }}
          onCard={() => openPrompt('card')}
        />
      </div>

      {(uploading || videoProgress !== null) && (
        <div className="pointer-events-none absolute bottom-20 left-1/2 flex -translate-x-1/2 items-center gap-2 rounded-full bg-zinc-900 px-3.5 py-1.5 text-xs font-medium text-white shadow-lg dark:bg-white dark:text-zinc-900">
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
          {videoProgress !== null ? <span className="tabular-nums">Đang tải video lên… {Math.round(videoProgress * 100)}%</span> : 'Đang tải ảnh lên…'}
        </div>
      )}
    </div>
  );
}

/** Where `words` are in a template, to select them. */
const pickIn = (template: string, words: string): [number, number] => [template.indexOf(words), template.indexOf(words) + words.length];

/** A Markdown link [text](url) that contains the range [start, end), if any. */
function linkAround(text: string, start: number, end: number) {
  const [a, b] = lineRange(text, start, end);
  const re = /\[([^\]]*)\]\(([^)\s]*)\)/g;
  for (let m; (m = re.exec(text.slice(a, b)));) {
    const s = a + m.index, e = s + m[0].length;
    if (s <= start && end <= e) return { start: s, end: e, text: m[1], url: m[2] };
  }
  return null;
}
