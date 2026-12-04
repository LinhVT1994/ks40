'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowDown, ArrowLeft, ArrowUp, Check, Eye, EyeOff, Loader2, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { createCategoryAction, deleteCategoryAction, moveCategoryAction, updateCategoryAction, type AdminCategoryRow } from '../../actions/categories';
import { CATEGORY_COLORS, CATEGORY_LABEL_MAX, categorySlugFrom, categoryTint, type CategoryColor } from '../../lib/product';
import { fieldClass } from '@/features/consultations/components/dialog-ui';
import { cn } from '@/lib/utils';

const COLORS = Object.entries(CATEGORY_COLORS) as [CategoryColor, (typeof CATEGORY_COLORS)[CategoryColor]][];

function ColorPicker({ value, onChange, disabled }: { value: string; onChange: (c: CategoryColor) => void; disabled?: boolean }) {
  return (
    <div role="radiogroup" aria-label="Màu" className="flex flex-wrap gap-1.5">
      {COLORS.map(([key, c]) => (
        <button key={key} type="button" role="radio" aria-checked={value === key} aria-label={c.label} title={c.label} disabled={disabled}
          onClick={() => onChange(key)}
          className={cn('h-6 w-6 rounded-full transition-all disabled:opacity-50', c.dot, value === key ? 'ring-2 ring-offset-2 ring-zinc-700 dark:ring-white dark:ring-offset-zinc-900' : 'opacity-70 hover:opacity-100')} />
      ))}
    </div>
  );
}

function Row({ c, first, last }: { c: AdminCategoryRow; first: boolean; last: boolean }) {
  const router = useRouter();
  const [label, setLabel] = useState(c.label);
  const [isPending, startTransition] = useTransition();
  const run = (fn: () => Promise<{ success: boolean; error?: string }>, ok?: string) => startTransition(async () => {
    const res = await fn();
    if (!res.success) { toast.error(res.error ?? 'Có lỗi xảy ra'); setLabel(c.label); return; }
    if (ok) toast.success(ok);
    router.refresh();
  });
  const saveLabel = () => { if (label.trim() && label.trim() !== c.label) run(() => updateCategoryAction(c.id, { label }), 'Đã đổi tên'); else setLabel(c.label); };

  return (
    <li className={cn('grid items-center gap-4 px-4 py-3.5 md:grid-cols-[auto_88px_1fr_auto_auto]', c.hidden && 'bg-zinc-50/60 dark:bg-white/[0.01]')}>
      <div className="flex flex-col">
        <button type="button" aria-label="Lên" disabled={first || isPending} onClick={() => run(() => moveCategoryAction(c.id, 'up'))} className="rounded p-0.5 text-zinc-400 hover:text-zinc-700 disabled:opacity-30 dark:hover:text-white"><ArrowUp className="h-3.5 w-3.5" /></button>
        <button type="button" aria-label="Xuống" disabled={last || isPending} onClick={() => run(() => moveCategoryAction(c.id, 'down'))} className="rounded p-0.5 text-zinc-400 hover:text-zinc-700 disabled:opacity-30 dark:hover:text-white"><ArrowDown className="h-3.5 w-3.5" /></button>
      </div>
      <div className={cn('flex aspect-[16/10] items-center justify-center rounded-lg bg-gradient-to-br text-[10px] font-semibold text-primary/80 ring-1 ring-black/[0.04]', categoryTint(c.color))}>{c.slug}</div>
      <div className="min-w-0 space-y-2">
        <div className="flex items-center gap-2">
          <input value={label} maxLength={CATEGORY_LABEL_MAX} aria-label="Tên danh mục" onChange={e => setLabel(e.target.value)} onBlur={saveLabel}
            onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') setLabel(c.label); }}
            className={cn(fieldClass, 'h-9 max-w-xs font-semibold')} />
          {c.hidden && <span className="rounded-full bg-zinc-200/70 dark:bg-white/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-zinc-500">Đang ẩn</span>}
        </div>
        <ColorPicker value={c.color} disabled={isPending} onChange={color => run(() => updateCategoryAction(c.id, { color }))} />
      </div>
      <span className="text-xs text-zinc-500 tabular-nums whitespace-nowrap">{c.products} sản phẩm</span>
      <div className="flex items-center gap-1.5">
        {isPending && <Loader2 className="h-4 w-4 animate-spin text-zinc-400" />}
        <button type="button" disabled={isPending} onClick={() => run(() => updateCategoryAction(c.id, { hidden: !c.hidden }), c.hidden ? 'Đã hiện danh mục' : 'Đã ẩn danh mục')}
          className="inline-flex h-8 items-center gap-1 rounded-lg border border-zinc-300 px-2.5 text-xs font-semibold text-zinc-600 hover:border-primary/40 hover:text-primary dark:border-white/10 dark:text-slate-300">
          {c.hidden ? <><Eye className="h-3.5 w-3.5" /> Hiện</> : <><EyeOff className="h-3.5 w-3.5" /> Ẩn</>}
        </button>
        <button type="button" disabled={isPending || c.products > 0} title={c.products > 0 ? 'Còn sản phẩm thuộc danh mục này: hãy ẩn thay vì xóa' : 'Xóa danh mục'}
          onClick={() => { if (confirm(`Xóa danh mục “${c.label}”?`)) run(() => deleteCategoryAction(c.id), 'Đã xóa danh mục'); }}
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-300 text-zinc-500 hover:border-rose-300 hover:text-rose-600 disabled:cursor-not-allowed disabled:opacity-40 dark:border-white/10" aria-label="Xóa">
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>
    </li>
  );
}

function AddForm() {
  const router = useRouter();
  const [label, setLabel] = useState('');
  const [slug, setSlug] = useState('');
  const [color, setColor] = useState<CategoryColor>('orange');
  const [isPending, startTransition] = useTransition();
  const autoSlug = categorySlugFrom(label);
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    startTransition(async () => {
      const res = await createCategoryAction({ label, slug: slug || autoSlug, color });
      if (!res.success) { toast.error(res.error); return; }
      toast.success('Đã thêm danh mục');
      setLabel(''); setSlug('');
      router.refresh();
    });
  };
  return (
    <form onSubmit={submit} className="rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-white/[0.02] p-5">
      <h2 className="text-sm font-semibold text-zinc-800 dark:text-white">Thêm danh mục</h2>
      <div className="mt-4 grid gap-4 md:grid-cols-[1fr_1fr_auto] md:items-end">
        <label className="block">
          <span className="mb-1.5 block text-xs font-medium text-zinc-600 dark:text-slate-300">Tên hiển thị</span>
          <input value={label} onChange={e => setLabel(e.target.value)} maxLength={CATEGORY_LABEL_MAX} placeholder="Ví dụ: Sách điện tử" required className={cn(fieldClass, 'h-10')} />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-xs font-medium text-zinc-600 dark:text-slate-300">Slug <span className="text-zinc-400">(trong URL, không đổi được sau này)</span></span>
          <input value={slug} onChange={e => setSlug(e.target.value.toLowerCase())} placeholder={autoSlug || 'sach-dien-tu'} maxLength={40} className={cn(fieldClass, 'h-10 font-mono text-xs')} />
        </label>
        <button type="submit" disabled={isPending || !label.trim()} className="ui-button h-10 justify-center disabled:opacity-50">
          {isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />} Thêm
        </button>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-4">
        <span className="text-xs font-medium text-zinc-600 dark:text-slate-300">Màu nền ảnh</span>
        <ColorPicker value={color} onChange={setColor} />
        <span className={cn('flex h-9 w-14 items-center justify-center rounded-md bg-gradient-to-br ring-1 ring-black/[0.04]', categoryTint(color))}><Check className="h-3.5 w-3.5 text-primary/60" /></span>
      </div>
    </form>
  );
}

export default function CategoriesAdmin({ rows }: { rows: AdminCategoryRow[] }) {
  return (
    <div className="mx-auto w-full max-w-[1400px] flex-1 p-4 md:p-6 lg:p-8 space-y-6">
      <div>
        <Link href="/admin/products" className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-500 hover:text-zinc-800 dark:hover:text-white"><ArrowLeft className="h-3.5 w-3.5" /> Sản phẩm</Link>
        <h1 className="mt-2 text-2xl font-bold font-display">Danh mục cửa hàng</h1>
        <p className="mt-1 text-sm text-zinc-500">Bộ lọc trên trang Cửa hàng và lựa chọn khi người bán đăng sản phẩm. Ẩn danh mục thì nó biến khỏi bộ lọc, sản phẩm cũ vẫn bán bình thường. Chỉ xóa được danh mục chưa có sản phẩm.</p>
      </div>
      <AddForm />
      <section className="overflow-hidden rounded-2xl border border-zinc-200 bg-white dark:border-white/10 dark:bg-white/[0.02]">
        {rows.length === 0 ? <p className="py-14 text-center text-sm text-zinc-500">Chưa có danh mục nào.</p> : (
          <ul className="divide-y divide-zinc-100 dark:divide-white/5">
            {rows.map((c, i) => <Row key={`${c.id}:${c.label}`} c={c} first={i === 0} last={i === rows.length - 1} />)}
          </ul>
        )}
      </section>
    </div>
  );
}
