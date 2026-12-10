'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  AlignHorizontalJustifyCenter, AlignHorizontalJustifyEnd, AlignHorizontalJustifyStart, AlignVerticalJustifyCenter,
  AlignVerticalJustifyEnd, AlignVerticalJustifyStart, ArrowDown, ArrowDownToLine, ArrowLeftRight, ArrowRight, ArrowUpToLine,
  CaseUpper, Circle, Copy, Diamond, Image as ImageIcon, Italic, Loader2, Minus, Spline, Square, Trash2, Type, Upload,
} from 'lucide-react';
import { FONTS } from '@/features/books/design/DesignedPage';
import type { DesignElement, DesignPage, Fill, ShapeElement, TextElement, TextFont } from '@/features/books/design/types';

/**
 * The studio's right-hand panel: what is picked (text, picture, shape, line) or, with nothing picked, the page. Every
 * field records one undo step when it is entered, then edits in place, so typing a word is one step, not one per key.
 */

const PALETTE = ['#ffffff', '#fffaf3', '#f5f5f7', '#d9dde8', '#6e6e73', '#1d1d1f', '#2b2d42', '#1b1b2f',
  '#ef476f', '#ff7a59', '#ffd166', '#06d6a0', '#118ab2', '#3a86ff', '#8338ec', '#ffe3ea', '#fff1c7', '#d8f8ec', '#e3f0ff', '#ece0ff'];
const ACCENT = '#3a86ff';

export const inputCls = 'h-8 w-full min-w-0 rounded-md border border-zinc-200 bg-white px-2 text-[13px] tabular-nums outline-none transition focus:border-[#3a86ff] focus:ring-2 focus:ring-[#3a86ff]/15 dark:border-white/10 dark:bg-zinc-800';
const softBtn = 'inline-flex h-8 items-center justify-center gap-1.5 rounded-md bg-zinc-100 px-2.5 text-[12.5px] font-medium text-zinc-700 transition hover:bg-zinc-200 disabled:opacity-50 dark:bg-white/10 dark:text-zinc-200 dark:hover:bg-white/15';

// ── Building blocks ──

function Section({ title, children, action }: { title?: string; children: ReactNode; action?: ReactNode }) {
  return (
    <section className="border-t border-zinc-100 px-4 py-3.5 first:border-t-0 dark:border-white/5">
      {title && (
        <div className="mb-2.5 flex items-center justify-between">
          <h3 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-400">{title}</h3>
          {action}
        </div>
      )}
      <div className="space-y-2">{children}</div>
    </section>
  );
}

/** A label on the left, its control on the right, both on one line. */
function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[72px_minmax(0,1fr)] items-center gap-2">
      <span className="truncate text-[12.5px] text-zinc-500 dark:text-zinc-400">{label}</span>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

function NumberField({ value, onChange, onFocus, min, max, step = 1, unit, placeholder }: {
  value: number | undefined; onChange: (v: number | undefined) => void; onFocus: () => void;
  min?: number; max?: number; step?: number; unit?: string; placeholder?: string;
}) {
  return (
    <div className="relative">
      <input type="number" className={`${inputCls} ${unit ? 'pr-7' : ''}`} value={value ?? ''} min={min} max={max} step={step} placeholder={placeholder}
        onFocus={onFocus} onChange={e => onChange(e.target.value === '' ? undefined : Math.min(max ?? Infinity, Math.max(min ?? -Infinity, Number(e.target.value))))} />
      {unit && <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[11px] text-zinc-400">{unit}</span>}
    </div>
  );
}

function Slider({ value, onChange, onStart, min = 0, max = 1, step = 0.05 }: { value: number; onChange: (v: number) => void; onStart: () => void; min?: number; max?: number; step?: number }) {
  return (
    <div className="flex items-center gap-2">
      <input type="range" min={min} max={max} step={step} value={value} onPointerDown={onStart} onKeyDown={onStart}
        onChange={e => onChange(Number(e.target.value))} className="h-1 flex-1 accent-[#3a86ff]" />
      <span className="w-9 text-right text-[12px] tabular-nums text-zinc-500">{Math.round(value * 100)}%</span>
    </div>
  );
}

export function Seg<T extends string | number>({ value, options, onChange }: { value: T | undefined; options: { v: T; label: ReactNode; title?: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="flex rounded-lg bg-zinc-100 p-0.5 dark:bg-white/5" role="radiogroup">
      {options.map(o => (
        <button key={String(o.v)} type="button" role="radio" aria-checked={value === o.v} title={o.title} aria-label={o.title} onClick={() => onChange(o.v)}
          className={`flex h-7 min-w-0 flex-1 items-center justify-center whitespace-nowrap rounded-md px-1.5 text-[12px] transition ${value === o.v ? 'bg-white font-semibold text-zinc-900 shadow-sm dark:bg-zinc-700 dark:text-white' : 'text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200'}`}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

function Toggle({ on, onChange, title, children }: { on: boolean; onChange: (v: boolean) => void; title: string; children: ReactNode }) {
  return (
    <button type="button" aria-pressed={on} title={title} aria-label={title} onClick={() => onChange(!on)}
      className={`inline-flex h-8 items-center justify-center gap-1.5 rounded-md border px-2.5 text-[12.5px] transition ${on ? 'border-[#3a86ff] bg-[#3a86ff]/10 font-medium text-[#1f5fd1]' : 'border-zinc-200 text-zinc-600 hover:bg-zinc-50 dark:border-white/10 dark:text-zinc-300 dark:hover:bg-white/5'}`}>
      {children}
    </button>
  );
}

function IconBtn({ children, onClick, title, danger }: { children: ReactNode; onClick: () => void; title: string; danger?: boolean }) {
  return (
    <button type="button" onClick={onClick} title={title} aria-label={title}
      className={`flex h-7 w-7 items-center justify-center rounded-md transition ${danger ? 'text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-500/10' : 'text-zinc-500 hover:bg-zinc-100 hover:text-zinc-800 dark:hover:bg-white/10 dark:hover:text-white'}`}>
      {children}
    </button>
  );
}

const NONE_BG = 'bg-[linear-gradient(135deg,#fff_45%,#ef476f_45%,#ef476f_55%,#fff_55%)]';

/** A colour: a swatch that opens the colours of this page, the palette and a free picker, beside the value written out. */
function ColorField({ value, onChange, onFocus, allowNone, pageColors }: {
  value: string | undefined; onChange: (v: string | undefined) => void; onFocus: () => void; allowNone?: boolean; pageColors: string[];
}) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, [open]);
  const hex = value && /^#[0-9a-f]{6}$/i.test(value) ? value : '#000000';
  const pick = (c: string | undefined) => { onFocus(); onChange(c); };
  const swatch = (c: string) => (
    <button key={c} type="button" title={c} aria-label={c} onClick={() => pick(c)}
      className={`h-6 w-6 rounded-md ring-1 ring-inset ring-black/10 transition hover:scale-110 ${value?.toLowerCase() === c.toLowerCase() ? 'outline outline-2 outline-offset-1 outline-[#3a86ff]' : ''}`} style={{ background: c }} />
  );
  return (
    <div ref={box} className="relative flex items-center gap-1.5">
      <button type="button" onClick={() => setOpen(v => !v)} aria-label="Chọn màu" title="Chọn màu"
        className={`h-8 w-8 shrink-0 rounded-md ring-1 ring-inset ring-black/15 ${value ? '' : NONE_BG}`} style={value ? { background: value } : undefined} />
      <input className={`${inputCls} font-mono text-[12px]`} value={value ?? ''} placeholder={allowNone ? 'Không màu' : '#000000'} spellCheck={false}
        onFocus={onFocus} onChange={e => onChange(e.target.value.trim() || undefined)} />
      {open && (
        <div className="absolute right-0 top-10 z-30 w-[236px] space-y-3 rounded-xl border border-black/5 bg-white p-3 shadow-xl dark:border-white/10 dark:bg-zinc-900">
          {pageColors.length > 0 && (
            <div>
              <p className="mb-1.5 text-[11px] font-medium text-zinc-400">Màu đang dùng trong trang</p>
              <div className="flex flex-wrap gap-1.5">{pageColors.slice(0, 14).map(swatch)}</div>
            </div>
          )}
          <div>
            <p className="mb-1.5 text-[11px] font-medium text-zinc-400">Bảng màu</p>
            <div className="grid grid-cols-8 gap-1.5">{PALETTE.map(swatch)}</div>
          </div>
          <div className="flex items-center gap-2">
            <label className="relative flex h-8 flex-1 cursor-pointer items-center justify-center gap-1.5 overflow-hidden rounded-md bg-zinc-100 text-[12px] font-medium text-zinc-600 hover:bg-zinc-200 dark:bg-white/10 dark:text-zinc-300">
              <span className="h-3.5 w-3.5 rounded-full bg-[conic-gradient(red,yellow,lime,cyan,blue,magenta,red)]" />Màu khác…
              <input type="color" value={hex} onFocus={onFocus} onChange={e => onChange(e.target.value)} className="absolute inset-0 cursor-pointer opacity-0" />
            </label>
            {allowNone && <button type="button" onClick={() => { pick(undefined); setOpen(false); }} className={`${softBtn} text-[12px]`}>Không màu</button>}
          </div>
        </div>
      )}
    </div>
  );
}

function WeightSelect({ value, onChange, onFocus }: { value: number; onChange: (v: TextElement['weight']) => void; onFocus: () => void }) {
  const names: Record<number, string> = { 400: 'Thường', 500: 'Vừa', 600: 'Đậm vừa', 700: 'Đậm', 800: 'Rất đậm' };
  return (
    <select className={inputCls} value={value} onFocus={onFocus} onChange={e => onChange(Number(e.target.value) as TextElement['weight'])}>
      {[400, 500, 600, 700, 800].map(w => <option key={w} value={w}>{names[w]}</option>)}
    </select>
  );
}

function FontPicker({ value, onChange }: { value: TextFont; onChange: (v: TextFont) => void }) {
  const fonts: { v: TextFont; label: string }[] = [{ v: 'serif', label: 'Sách' }, { v: 'sans', label: 'Hiện đại' }, { v: 'display', label: 'Tiêu đề' }, { v: 'mono', label: 'Mã' }];
  return (
    <div className="grid grid-cols-4 gap-1.5" role="radiogroup" aria-label="Kiểu chữ">
      {fonts.map(f => (
        <button key={f.v} type="button" role="radio" aria-checked={value === f.v} onClick={() => onChange(f.v)}
          className={`flex flex-col items-center rounded-lg border py-1.5 transition ${value === f.v ? 'border-[#3a86ff] bg-[#3a86ff]/[0.06]' : 'border-zinc-200 hover:border-zinc-300 dark:border-white/10'}`}>
          <span className="text-[17px] leading-tight" style={{ fontFamily: FONTS[f.v], fontWeight: f.v === 'display' ? 800 : 500 }}>Aa</span>
          <span className="mt-0.5 text-[10.5px] text-zinc-500">{f.label}</span>
        </button>
      ))}
    </div>
  );
}

// ── The picked element ──

export type Align = 'left' | 'hcenter' | 'right' | 'top' | 'vcenter' | 'bottom';

const KIND: Record<string, { label: string; icon: ReactNode }> = {
  text: { label: 'Chữ', icon: <Type className="h-4 w-4" /> },
  image: { label: 'Ảnh', icon: <ImageIcon className="h-4 w-4" /> },
  connector: { label: 'Đường nối', icon: <Spline className="h-4 w-4" /> },
  rect: { label: 'Hình chữ nhật', icon: <Square className="h-4 w-4" /> },
  circle: { label: 'Hình tròn', icon: <Circle className="h-4 w-4" /> },
  diamond: { label: 'Hình thoi', icon: <Diamond className="h-4 w-4" /> },
  line: { label: 'Đường kẻ', icon: <Minus className="h-4 w-4" /> },
};

export function ElementPanel({ el, onChange, checkpoint, onUpload, uploading, onDelete, onDuplicate, onLayer, onNextStep, onAlign, onEditText, pageColors }: {
  el: DesignElement;
  onChange: (patch: Partial<DesignElement>, snapshot: boolean) => void;
  checkpoint: () => void;
  onUpload: () => void; uploading: boolean;
  onDelete: () => void; onDuplicate: () => void; onLayer: (d: 'up' | 'down') => void;
  onNextStep: (d: 'right' | 'down') => void;
  onAlign: (a: Align) => void;
  onEditText: () => void;
  pageColors: string[];
}) {
  const set = (patch: Partial<DesignElement>) => onChange(patch, false);
  const focus = checkpoint;
  const step = (patch: Partial<DesignElement>) => { focus(); set(patch); };
  const kind = KIND[el.type === 'shape' ? el.shape : el.type];
  const cf = { onFocus: focus, pageColors };

  return (
    <div>
      <div className="sticky top-0 z-10 flex items-center justify-between border-b border-zinc-100 bg-white/95 px-4 py-2.5 backdrop-blur dark:border-white/5 dark:bg-zinc-900/95">
        <p className="flex items-center gap-2 text-[13px] font-semibold"><span className="text-[#3a86ff]">{kind.icon}</span>{kind.label}</p>
        <div className="flex">
          <IconBtn onClick={() => onLayer('up')} title="Đưa lên trên cùng"><ArrowUpToLine className="h-4 w-4" /></IconBtn>
          <IconBtn onClick={() => onLayer('down')} title="Đưa xuống dưới cùng"><ArrowDownToLine className="h-4 w-4" /></IconBtn>
          <IconBtn onClick={onDuplicate} title="Nhân bản (⌘D)"><Copy className="h-4 w-4" /></IconBtn>
          <IconBtn onClick={onDelete} title="Xoá (Delete)" danger><Trash2 className="h-4 w-4" /></IconBtn>
        </div>
      </div>

      {el.type !== 'connector' && (
        <Section>
          <div className="grid grid-cols-6 gap-1 rounded-lg bg-zinc-100 p-0.5 dark:bg-white/5">
            {([
              ['left', 'Sát lề trái', AlignHorizontalJustifyStart], ['hcenter', 'Giữa trang theo chiều ngang', AlignHorizontalJustifyCenter], ['right', 'Sát lề phải', AlignHorizontalJustifyEnd],
              ['top', 'Sát lề trên', AlignVerticalJustifyStart], ['vcenter', 'Giữa trang theo chiều dọc', AlignVerticalJustifyCenter], ['bottom', 'Sát lề dưới', AlignVerticalJustifyEnd],
            ] as const).map(([a, title, Icon]) => (
              <button key={a} type="button" title={title} aria-label={title} onClick={() => onAlign(a)}
                className="flex h-7 items-center justify-center rounded-md text-zinc-500 transition hover:bg-white hover:text-zinc-900 hover:shadow-sm dark:hover:bg-zinc-700 dark:hover:text-white">
                <Icon className="h-4 w-4" />
              </button>
            ))}
          </div>
        </Section>
      )}

      {el.type === 'text' && (
        <>
          <Section title="Nội dung" action={<button type="button" onClick={onEditText} className="text-[11.5px] font-medium text-[#3a86ff] hover:underline">Sửa trên trang</button>}>
            <textarea className="min-h-24 w-full resize-y rounded-md border border-zinc-200 bg-white p-2 text-[13px] leading-relaxed outline-none transition focus:border-[#3a86ff] focus:ring-2 focus:ring-[#3a86ff]/15 dark:border-white/10 dark:bg-zinc-800"
              value={el.text} onFocus={focus} onChange={e => set({ text: e.target.value })} />
            <p className="text-[11px] leading-snug text-zinc-400">Dòng trống tách đoạn · “- ” đầu dòng thành danh sách · **đậm** · *nghiêng*</p>
          </Section>
          <Section title="Kiểu chữ">
            <FontPicker value={el.font ?? 'sans'} onChange={v => step({ font: v })} />
            <div className="grid grid-cols-2 gap-2">
              <NumberField value={el.size ?? 16} min={6} max={200} unit="cỡ" onFocus={focus} onChange={v => set({ size: v })} />
              <WeightSelect value={el.weight ?? 400} onFocus={focus} onChange={v => set({ weight: v })} />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <NumberField value={el.lineHeight} step={0.05} min={0.8} max={3} placeholder={(el.size ?? 16) >= 32 ? '1.15' : '1.5'} unit="dòng" onFocus={focus} onChange={v => set({ lineHeight: v })} />
              <NumberField value={el.letterSpacing} step={0.01} min={-0.1} max={0.5} placeholder="0" unit="giãn" onFocus={focus} onChange={v => set({ letterSpacing: v })} />
            </div>
            <div className="flex gap-1.5">
              <div className="flex-1"><Seg value={el.align ?? 'left'} onChange={v => step({ align: v })} options={[{ v: 'left', label: 'Trái' }, { v: 'center', label: 'Giữa' }, { v: 'right', label: 'Phải' }]} /></div>
              <Toggle on={!!el.italic} title="Nghiêng" onChange={on => step({ italic: on || undefined })}><Italic className="h-3.5 w-3.5" /></Toggle>
              <Toggle on={!!el.uppercase} title="IN HOA" onChange={on => step({ uppercase: on || undefined })}><CaseUpper className="h-4 w-4" /></Toggle>
            </div>
            <Seg value={el.valign ?? 'top'} onChange={v => step({ valign: v })} options={[{ v: 'top', label: 'Chữ ở trên' }, { v: 'middle', label: 'Ở giữa' }, { v: 'bottom', label: 'Ở dưới' }]} />
            <Field label="Màu chữ"><ColorField value={el.color} {...cf} onChange={v => set({ color: v })} /></Field>
          </Section>
          <Section title="Hộp nền">
            <Field label="Màu nền"><ColorField value={el.bg} allowNone {...cf} onChange={v => set({ bg: v })} /></Field>
            {el.bg && (
              <div className="grid grid-cols-2 gap-2">
                <NumberField value={el.padding} min={0} max={200} placeholder="0" unit="đệm" onFocus={focus} onChange={v => set({ padding: v })} />
                <NumberField value={el.radius} min={0} max={400} placeholder="0" unit="bo" onFocus={focus} onChange={v => set({ radius: v })} />
              </div>
            )}
          </Section>
        </>
      )}

      {el.type === 'image' && (
        <Section title="Ảnh">
          <div className="overflow-hidden rounded-lg bg-[repeating-conic-gradient(#f1f1f4_0_25%,#fff_0_50%)] bg-[length:16px_16px] ring-1 ring-black/5">
            {/* eslint-disable-next-line @next/next/no-img-element -- the picked picture */}
            <img src={el.src} alt="" className="mx-auto max-h-36 object-contain" />
          </div>
          <button type="button" onClick={onUpload} disabled={uploading} className={`${softBtn} w-full`}>
            {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}Đổi ảnh
          </button>
          <Field label="Link"><input className={`${inputCls} text-[12px]`} value={el.src} onFocus={focus} onChange={e => set({ src: e.target.value })} /></Field>
          <Seg value={el.fit ?? 'cover'} onChange={v => step({ fit: v })} options={[{ v: 'cover', label: 'Lấp đầy khung' }, { v: 'contain', label: 'Hiện trọn ảnh' }]} />
          <div className="flex gap-2">
            <div className="flex-1"><NumberField value={el.radius} min={0} max={400} placeholder="0" unit="bo" onFocus={focus} onChange={v => set({ radius: v })} /></div>
            <Toggle on={!!el.shadow} title="Đổ bóng" onChange={on => step({ shadow: on || undefined })}>Đổ bóng</Toggle>
          </div>
          <Field label="Mô tả"><input className={inputCls} value={el.alt ?? ''} placeholder="Ảnh này cho thấy…" onFocus={focus} onChange={e => set({ alt: e.target.value || undefined })} /></Field>
          <Field label="Chú thích"><input className={inputCls} value={el.caption ?? ''} placeholder="Hiện dưới ảnh" onFocus={focus} onChange={e => set({ caption: e.target.value || undefined })} /></Field>
          {!el.alt && <p className="text-[11px] leading-snug text-amber-600">Thêm mô tả để người dùng trình đọc màn hình và công cụ tìm kiếm hiểu ảnh.</p>}
        </Section>
      )}

      {el.type === 'connector' && (
        <>
          <Section title="Đường">
            <Seg value={el.route ?? 'straight'} onChange={v => step({ route: v })} options={[{ v: 'straight', label: 'Thẳng' }, { v: 'elbow', label: 'Gấp khúc' }, { v: 'curve', label: 'Cong' }]} />
            <Field label="Đầu"><Seg value={el.startHead ?? 'none'} onChange={v => step({ startHead: v })} options={[{ v: 'none', label: '—', title: 'Không có' }, { v: 'arrow', label: '◀', title: 'Mũi tên' }, { v: 'dot', label: '●', title: 'Chấm' }]} /></Field>
            <Field label="Cuối"><Seg value={el.endHead ?? 'arrow'} onChange={v => step({ endHead: v })} options={[{ v: 'none', label: '—', title: 'Không có' }, { v: 'arrow', label: '▶', title: 'Mũi tên' }, { v: 'dot', label: '●', title: 'Chấm' }]} /></Field>
            <div className="flex gap-2">
              <Toggle on={!!el.dashed} title="Nét đứt" onChange={on => step({ dashed: on || undefined })}>Nét đứt</Toggle>
              <button type="button" onClick={() => step({ from: el.to, to: el.from, startHead: el.endHead ?? 'arrow', endHead: el.startHead ?? 'none' })} className={`${softBtn} flex-1`}>
                <ArrowLeftRight className="h-4 w-4" />Đảo chiều
              </button>
            </div>
            <Field label="Chữ"><input className={inputCls} value={el.label ?? ''} placeholder="Có / Không…" onFocus={focus} onChange={e => set({ label: e.target.value || undefined })} /></Field>
            <Field label="Màu"><ColorField value={el.stroke} {...cf} onChange={v => set({ stroke: v })} /></Field>
            <Field label="Độ dày"><NumberField value={el.strokeWidth ?? 2} min={0.5} max={20} step={0.5} onFocus={focus} onChange={v => set({ strokeWidth: v })} /></Field>
          </Section>
          <Section><p className="text-[11.5px] leading-relaxed text-zinc-500">Kéo chấm ở hai đầu sang hình khác để nối lại. Chấm đặc là đang bám vào hình: hình đi đâu, đường theo đó.</p></Section>
        </>
      )}

      {el.type === 'shape' && el.shape !== 'line' && (
        <Section title="Chữ trong hình" action={<button type="button" onClick={onEditText} className="text-[11.5px] font-medium text-[#3a86ff] hover:underline">Sửa trên trang</button>}>
          <textarea className="min-h-14 w-full resize-y rounded-md border border-zinc-200 bg-white p-2 text-[13px] outline-none transition focus:border-[#3a86ff] focus:ring-2 focus:ring-[#3a86ff]/15 dark:border-white/10 dark:bg-zinc-800"
            value={el.text ?? ''} placeholder="Tên bước, câu hỏi…" onFocus={focus} onChange={e => set({ text: e.target.value || undefined })} />
          {el.text && (
            <>
              <div className="grid grid-cols-2 gap-2">
                <NumberField value={el.textSize ?? 16} min={6} max={120} unit="cỡ" onFocus={focus} onChange={v => set({ textSize: v })} />
                <WeightSelect value={el.textWeight ?? 600} onFocus={focus} onChange={v => set({ textWeight: v })} />
              </div>
              <Field label="Màu chữ"><ColorField value={el.textColor} {...cf} onChange={v => set({ textColor: v })} /></Field>
            </>
          )}
          <div className="grid grid-cols-2 gap-2 pt-0.5">
            <button type="button" onClick={() => onNextStep('right')} className={softBtn}><ArrowRight className="h-3.5 w-3.5" />Bước bên phải</button>
            <button type="button" onClick={() => onNextStep('down')} className={softBtn}><ArrowDown className="h-3.5 w-3.5" />Bước bên dưới</button>
          </div>
        </Section>
      )}

      {el.type === 'shape' && (
        <Section title={el.shape === 'line' ? 'Đường kẻ' : 'Màu và viền'}>
          {el.shape !== 'line' && <Field label="Màu nền"><ColorField value={el.fill} allowNone {...cf} onChange={v => set({ fill: v as ShapeElement['fill'] })} /></Field>}
          <Field label={el.shape === 'line' ? 'Màu' : 'Viền'}><ColorField value={el.stroke} allowNone {...cf} onChange={v => set({ stroke: v })} /></Field>
          <div className="grid grid-cols-2 gap-2">
            <NumberField value={el.strokeWidth} min={0} max={40} placeholder="2" unit="dày" onFocus={focus} onChange={v => set({ strokeWidth: v })} />
            {el.shape === 'rect' && <NumberField value={el.radius} min={0} max={400} placeholder="0" unit="bo" onFocus={focus} onChange={v => set({ radius: v })} />}
          </div>
        </Section>
      )}

      {el.type !== 'connector' && (
        <Section title="Vị trí và cỡ">
          <div className="grid grid-cols-2 gap-2">
            {(['x', 'y', 'w', 'h'] as const).map(k => (
              <NumberField key={k} value={Math.round(el[k])} unit={({ x: 'X', y: 'Y', w: 'R', h: 'C' })[k]} onFocus={focus} onChange={v => set({ [k]: v ?? 0 } as Partial<DesignElement>)} />
            ))}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <NumberField value={el.rotate} min={-180} max={180} placeholder="0" unit="°" onFocus={focus} onChange={v => set({ rotate: v || undefined })} />
            <span />
          </div>
          <Field label="Độ rõ"><Slider value={el.opacity ?? 1} onStart={focus} onChange={v => set({ opacity: v >= 1 ? undefined : v })} /></Field>
        </Section>
      )}
    </div>
  );
}

// ── The page, when nothing is picked ──

export function PagePanel({ page, index, count, onChange, checkpoint, onUpload, uploading, pageColors }: {
  page: DesignPage; index: number; count: number;
  onChange: (bg: Fill | undefined, snapshot: boolean) => void;
  checkpoint: () => void;
  onUpload: () => void; uploading: boolean;
  pageColors: string[];
}) {
  const bg = page.bg ?? {};
  const set = (patch: Partial<Fill>) => onChange({ ...bg, ...patch }, false);
  const mode: 'color' | 'gradient' = bg.gradient ? 'gradient' : 'color';
  const cf = { onFocus: checkpoint, pageColors };
  return (
    <div>
      <div className="border-b border-zinc-100 px-4 py-2.5 dark:border-white/5">
        <p className="text-[13px] font-semibold">Trang {index + 1} <span className="font-normal text-zinc-400">/ {count}</span></p>
      </div>
      <Section>
        <p className="text-[12px] leading-relaxed text-zinc-500">Bấm vào chữ, ảnh hay hình để sửa; nhấp đúp vào chữ để gõ ngay trên trang. Bấm ra ngoài để quay lại đây.</p>
      </Section>
      <Section title="Nền trang">
        <Seg value={mode} onChange={v => {
          checkpoint();
          if (v === 'gradient') set({ gradient: { from: bg.color ?? '#ff7a59', to: '#ffcf6b', angle: 150 } });
          else onChange({ ...bg, gradient: undefined }, false);
        }} options={[{ v: 'color', label: 'Một màu' }, { v: 'gradient', label: 'Chuyển màu' }]} />
        {mode === 'color' && <Field label="Màu"><ColorField value={bg.color} {...cf} onChange={v => set({ color: v })} /></Field>}
        {mode === 'gradient' && bg.gradient && (
          <>
            <div className="h-6 rounded-md ring-1 ring-inset ring-black/10" style={{ background: `linear-gradient(90deg, ${[bg.gradient.from, bg.gradient.via, bg.gradient.to].filter(Boolean).join(', ')})` }} />
            <Field label="Từ"><ColorField value={bg.gradient.from} {...cf} onChange={v => v && set({ gradient: { ...bg.gradient!, from: v } })} /></Field>
            <Field label="Giữa"><ColorField value={bg.gradient.via} allowNone {...cf} onChange={v => set({ gradient: { ...bg.gradient!, via: v } })} /></Field>
            <Field label="Đến"><ColorField value={bg.gradient.to} {...cf} onChange={v => v && set({ gradient: { ...bg.gradient!, to: v } })} /></Field>
            <Field label="Góc"><NumberField value={bg.gradient.angle ?? 135} min={0} max={360} unit="°" onFocus={checkpoint} onChange={v => set({ gradient: { ...bg.gradient!, angle: v } })} /></Field>
          </>
        )}
      </Section>
      <Section title="Ảnh nền">
        {bg.image && (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element -- the page's background picture */}
            <img src={bg.image.src} alt="" className="max-h-32 w-full rounded-lg bg-zinc-100 object-cover ring-1 ring-black/5" />
            <Seg value={bg.image.fit ?? 'cover'} onChange={v => { checkpoint(); set({ image: { ...bg.image!, fit: v } }); }} options={[{ v: 'cover', label: 'Lấp đầy trang' }, { v: 'contain', label: 'Hiện trọn ảnh' }]} />
            <Field label="Độ rõ"><Slider value={bg.image.opacity ?? 1} min={0.05} onStart={checkpoint} onChange={v => set({ image: { ...bg.image!, opacity: v } })} /></Field>
          </>
        )}
        <div className="flex gap-2">
          <button type="button" onClick={onUpload} disabled={uploading} className={`${softBtn} flex-1`}>
            {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}{bg.image ? 'Đổi ảnh nền' : 'Chọn ảnh nền'}
          </button>
          {bg.image && <button type="button" onClick={() => { checkpoint(); set({ image: undefined }); }} className={`${softBtn} text-rose-600`}>Bỏ</button>}
        </div>
      </Section>
    </div>
  );
}

export { ACCENT };
