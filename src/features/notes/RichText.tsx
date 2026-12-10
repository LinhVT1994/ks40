'use client';

/**
 * The writing space of a note or a card. Pick out some words and a small bar comes up above them: bold, italic,
 * underline, strike-through, a colour or a highlighter, and a way to take it all off again. ⌘B, ⌘I and ⌘U work too.
 * What is written is kept as rich.ts says: plain text until something is formatted.
 */
import { useEffect, useImperativeHandle, useRef, useState, type CSSProperties, type Ref } from 'react';
import { createPortal } from 'react-dom';
import { Bold, Eraser, Italic, Strikethrough, Underline } from 'lucide-react';
import { toast } from 'sonner';
import { RICH_INKS, RICH_MARKS, fromEditor, toEditorHtml } from './rich';


/** Where the caret last was in each writing space, so an icon picked from elsewhere goes there. */
const carets = new WeakMap<HTMLElement, Range>();

/** Puts some text in a writing space, where its caret was (at the end if it never had one). */
export function insertInto(el: HTMLElement | null, text: string) {
  if (!el) return;
  el.focus({ preventScroll: true });
  const sel = window.getSelection(); if (!sel) return;
  let r = carets.get(el);
  if (!r || !el.contains(r.startContainer)) { r = document.createRange(); r.selectNodeContents(el); r.collapse(false); }
  sel.removeAllRanges(); sel.addRange(r);
  document.execCommand('insertText', false, text);
}

export function RichText({ value, onChange, elRef, placeholder, label, maxLength, className = '', style }: {
  value: string; onChange: (v: string) => void; elRef?: Ref<HTMLDivElement | null>;
  placeholder?: string; label: string; maxLength: number; className?: string; style?: CSSProperties;
}) {
  const el = useRef<HTMLDivElement>(null);
  useImperativeHandle(elRef, () => el.current as HTMLDivElement, []);
  const last = useRef<string | null>(null);
  const [bar, setBar] = useState<{ x: number; y: number } | null>(null);
  const [, redraw] = useState(0);
  const [colors, setColors] = useState(false);

  // What comes from outside is drawn again; what was just typed is not, or the caret would jump.
  useEffect(() => {
    const d = el.current; if (!d || value === last.current) return;
    d.innerHTML = toEditorHtml(value);
    last.current = value;
  }, [value]);

  const emit = () => {
    const d = el.current; if (!d) return;
    const v = fromEditor(d);
    if (v.length > maxLength) {
      d.innerHTML = toEditorHtml(last.current ?? '');
      toast.error(`Note dài tối đa ${maxLength} ký tự.`);
      return;
    }
    if (!v && d.innerHTML) d.innerHTML = ''; // so the placeholder shows
    if (v === last.current) return;
    last.current = v;
    onChange(v);
  };

  // The bar follows the words picked out, while the writing space has the focus.
  const place = () => {
    const d = el.current; const sel = window.getSelection();
    if (d && sel?.rangeCount && d.contains(sel.getRangeAt(0).startContainer)) carets.set(d, sel.getRangeAt(0).cloneRange());
    if (!d || !sel || !sel.rangeCount || sel.isCollapsed || !d.contains(sel.getRangeAt(0).commonAncestorContainer)) { setBar(null); return; }
    const r = sel.getRangeAt(0).getBoundingClientRect();
    setBar({ x: Math.min(window.innerWidth - 170, Math.max(170, r.left + r.width / 2)), y: Math.max(56, r.top) });
  };
  const [focused, setFocused] = useState(false);
  useEffect(() => {
    if (!focused) return;
    document.addEventListener('selectionchange', place);
    window.addEventListener('scroll', place, true);
    return () => { document.removeEventListener('selectionchange', place); window.removeEventListener('scroll', place, true); };
  });

  const run = (cmd: string, arg?: string) => {
    document.execCommand('styleWithCSS', false, 'false');
    document.execCommand(cmd, false, arg);
    emit();
    redraw(n => n + 1);
  };
  const mark = (rgb: readonly number[] | null) => {
    document.execCommand('styleWithCSS', false, 'true');
    document.execCommand('hiliteColor', false, rgb ? `rgb(${rgb.join(', ')})` : 'transparent');
    document.execCommand('styleWithCSS', false, 'false');
    emit();
  };
  const on = (cmd: string) => { try { return document.queryCommandState(cmd); } catch { return false; } };

  return (
    <>
      <div ref={el} contentEditable suppressContentEditableWarning role="textbox" aria-multiline aria-label={label} data-placeholder={placeholder}
        className={`rich-text ${className}`} style={style}
        onInput={emit}
        onFocus={() => setFocused(true)}
        onBlur={() => { setFocused(false); setBar(null); setColors(false); }}
        onKeyDown={e => {
          // A new line is a line break, not a block: the text stays flat.
          if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); document.execCommand('insertLineBreak'); emit(); }
        }}
        onPaste={e => { e.preventDefault(); document.execCommand('insertText', false, e.clipboardData.getData('text/plain')); }}
        onDrop={e => e.preventDefault()} />
      {bar && createPortal(
        <div role="toolbar" aria-label="Định dạng chữ" onMouseDown={e => e.preventDefault()}
          className="sticky-note-in fixed z-[300] -translate-x-1/2 -translate-y-[calc(100%+8px)] rounded-2xl bg-white/95 p-1 text-zinc-700 shadow-[0_10px_28px_-10px_rgb(0_0_0/0.35)] ring-1 ring-black/10 backdrop-blur dark:bg-zinc-900/95 dark:text-zinc-200 dark:ring-white/10"
          style={{ left: bar.x, top: bar.y }}>
          <div className="flex items-center gap-px">
            {([['bold', Bold, 'Đậm (⌘B)'], ['italic', Italic, 'Nghiêng (⌘I)'], ['underline', Underline, 'Gạch chân (⌘U)'], ['strikeThrough', Strikethrough, 'Gạch ngang']] as const).map(([cmd, Icon, name]) => (
              <button key={cmd} type="button" title={name} aria-label={name} aria-pressed={on(cmd)} onClick={() => run(cmd)}
                className={`flex h-7 w-7 items-center justify-center rounded-xl transition hover:bg-black/[0.06] dark:hover:bg-white/10 ${on(cmd) ? 'bg-black/[0.08] text-zinc-950 dark:bg-white/15 dark:text-white' : ''}`}>
                <Icon size={14} strokeWidth={2.4} />
              </button>
            ))}
            <span className="mx-0.5 h-4 w-px bg-black/10 dark:bg-white/15" aria-hidden />
            <button type="button" title="Màu chữ" aria-label="Màu chữ" aria-expanded={colors} onClick={() => setColors(c => !c)}
              className={`flex h-7 w-7 flex-col items-center justify-center rounded-xl transition hover:bg-black/[0.06] dark:hover:bg-white/10 ${colors ? 'bg-black/[0.08] dark:bg-white/15' : ''}`}>
              <span className="text-[13px] font-bold leading-none">A</span>
              <span className="mt-0.5 h-[3px] w-3.5 rounded-full" style={{ background: 'linear-gradient(90deg,#dc2626,#ea580c,#16a34a,#2563eb,#9333ea)' }} />
            </button>
            <button type="button" title="Xoá định dạng" aria-label="Xoá định dạng" onClick={() => { mark(null); run('removeFormat'); }}
              className="flex h-7 w-7 items-center justify-center rounded-xl transition hover:bg-black/[0.06] dark:hover:bg-white/10"><Eraser size={14} /></button>
          </div>
          {colors && (
            <div className="mt-1 flex items-center gap-1 border-t border-black/[0.06] px-1 pb-0.5 pt-1.5 dark:border-white/10">
              {RICH_INKS.map(m => (
                <button key={m.key} type="button" title={`Chữ ${m.name.toLowerCase()}`} aria-label={`Chữ màu ${m.name}`}
                  onClick={() => run('foreColor', `#${m.rgb.map(v => v.toString(16).padStart(2, '0')).join('')}`)}
                  className="h-[18px] w-[18px] rounded-full ring-2 ring-white transition hover:scale-125 dark:ring-zinc-900" style={{ background: `rgb(${m.rgb.join(',')})` }} />
              ))}
              <span className="mx-0.5 h-4 w-px bg-black/10 dark:bg-white/15" aria-hidden />
              {RICH_MARKS.map(m => (
                <button key={m.key} type="button" title={`Tô nền ${m.name.toLowerCase()}`} aria-label={`Tô nền ${m.name}`} onClick={() => mark(m.rgb)}
                  className="flex h-[18px] w-[18px] items-center justify-center rounded-[5px] text-[10px] font-bold text-zinc-700 transition hover:scale-125" style={{ background: `rgb(${m.rgb.join(',')})` }}>a</button>
              ))}
            </div>
          )}
        </div>,
        document.body,
      )}
    </>
  );
}
