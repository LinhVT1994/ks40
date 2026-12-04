'use client';

import { useState } from 'react';
import { Clock, EyeOff, Package, Plus, Trash2 } from 'lucide-react';
import { formatVnd } from '../lib/payment';
import {
  MAX_PACKAGES, PACKAGE_DESCRIPTION_MAX, PACKAGE_DURATIONS, PACKAGE_NAME_MAX, PRICE_MIN, newPackageId, platformFee, type ConsultationPackage,
} from '../lib/packages';
import { Dialog, FieldLabel, GhostButton, PrimaryButton, Segmented, fieldClass } from './dialog-ui';
import { cn } from '@/lib/utils';

const PRICE_PRESETS = [0, 99_000, 199_000, 299_000, 499_000];
const short = (v: number) => (v === 0 ? 'Miễn phí' : `${v / 1000}k`);
const SUGGESTIONS: Omit<ConsultationPackage, 'id' | 'active'>[] = [
  { name: 'Hỏi nhanh', durationMin: 30, price: 199_000 },
  { name: 'Mentoring 1:1', durationMin: 60, price: 299_000 },
];

/** Create or edit one package. */
function PackageDialog({ value, isNew, paymentReady, feePercent, onSave, onDelete, onClose }: {
  value: ConsultationPackage;
  isNew: boolean;
  paymentReady: boolean;
  feePercent: number;
  onSave: (p: ConsultationPackage) => void;
  onDelete?: () => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState(value);
  const set = <K extends keyof ConsultationPackage>(k: K, v: ConsultationPackage[K]) => setDraft(d => ({ ...d, [k]: v }));
  const canPrice = paymentReady || value.price > 0;
  const nameError = !draft.name.trim() ? 'Hãy đặt tên cho gói' : null;
  const priceError = draft.price > 0 && draft.price < PRICE_MIN ? `Tối thiểu ${formatVnd(PRICE_MIN)}, hoặc 0 nếu miễn phí` : null;
  const fee = platformFee(draft.price, feePercent);

  return (
    <Dialog titleId="pkg-title" title={isNew ? 'Thêm gói tư vấn' : 'Sửa gói tư vấn'} icon={<Package />} onClose={onClose}
      footer={<>
        {onDelete ? (
          <GhostButton onClick={onDelete} className="!text-rose-600 hover:!bg-rose-50 dark:hover:!bg-rose-500/10 -ml-2"><Trash2 className="w-3.5 h-3.5" /> Xóa gói</GhostButton>
        ) : <span />}
        <div className="flex items-center gap-1.5">
          <GhostButton onClick={onClose}>Hủy</GhostButton>
          <PrimaryButton disabled={!!nameError || !!priceError} onClick={() => onSave({ ...draft, name: draft.name.trim(), description: draft.description?.trim() || undefined })}>Lưu gói</PrimaryButton>
        </div>
      </>}>

      {isNew && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-0.5 text-[11px] text-zinc-500">Gợi ý</span>
          {SUGGESTIONS.map(s => (
            <button key={s.name} type="button" onClick={() => setDraft(d => ({ ...d, ...s, price: canPrice ? s.price : 0 }))}
              className="h-7 px-2.5 rounded-full border border-primary/25 bg-primary/5 text-primary text-[11px] font-medium hover:bg-primary/10">
              {s.name} · {s.durationMin}′{canPrice && ` · ${short(s.price)}`}
            </button>
          ))}
        </div>
      )}

      <div>
        <FieldLabel htmlFor="pkg-name">Tên gói</FieldLabel>
        <input id="pkg-name" value={draft.name} maxLength={PACKAGE_NAME_MAX} autoFocus={!isNew} onChange={e => set('name', e.target.value)}
          placeholder="Ví dụ: Mentoring 1:1" className={fieldClass} />
      </div>

      <div>
        <FieldLabel icon={<Clock />}>Thời lượng</FieldLabel>
        <Segmented ariaLabel="Thời lượng gói" options={PACKAGE_DURATIONS.map(d => ({ value: d, label: `${d}′` }))}
          isActive={d => d === draft.durationMin} onToggle={d => set('durationMin', d)} />
      </div>

      <div>
        <FieldLabel htmlFor="pkg-price">Giá</FieldLabel>
        {canPrice ? (
          <>
            <div className="relative">
              <input id="pkg-price" inputMode="numeric" value={draft.price ? draft.price.toLocaleString('vi-VN') : ''} placeholder="0 — miễn phí"
                onChange={e => set('price', Math.min(50_000_000, Number(e.target.value.replace(/\D/g, '')) || 0))}
                className={cn(fieldClass, 'pr-10 tabular-nums font-medium', priceError && 'border-rose-400')} />
              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-zinc-400">đ</span>
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {PRICE_PRESETS.map(v => (
                <button key={v} type="button" onClick={() => set('price', v)} aria-pressed={draft.price === v}
                  className={cn('h-7 px-2.5 rounded-md border text-xs font-medium transition-colors',
                    draft.price === v ? 'border-primary bg-primary/10 text-primary' : 'border-zinc-200 dark:border-white/10 text-zinc-500 hover:border-primary/40')}>
                  {short(v)}
                </button>
              ))}
            </div>
            <p className={cn('mt-1.5 text-[11px]', priceError ? 'text-rose-600' : 'text-zinc-500')}>
              {priceError ?? (draft.price === 0 ? 'Miễn phí: người đặt gửi yêu cầu ngay, không cần chuyển khoản.'
                : feePercent > 0 ? <>Phí nền tảng {feePercent}% ({formatVnd(fee)}) · bạn nhận <strong className="text-zinc-700 dark:text-slate-200">{formatVnd(draft.price - fee)}</strong> mỗi buổi.</>
                : <>Bạn nhận <strong className="text-zinc-700 dark:text-slate-200">{formatVnd(draft.price)}</strong> mỗi buổi.</>)}
            </p>
          </>
        ) : (
          <p className="text-[11px] rounded-lg px-3 py-2 bg-zinc-50 text-zinc-600 dark:bg-white/5 dark:text-slate-400">Hệ thống chưa có tài khoản nhận tiền, nên hiện chỉ tạo được gói miễn phí.</p>
        )}
      </div>

      <div>
        <FieldLabel htmlFor="pkg-desc" hint="(không bắt buộc)">Mô tả ngắn</FieldLabel>
        <textarea id="pkg-desc" rows={2} maxLength={PACKAGE_DESCRIPTION_MAX} value={draft.description ?? ''} onChange={e => set('description', e.target.value)}
          placeholder="Ví dụ: Review mô hình Revit và gợi ý cách tổ chức family." className={cn(fieldClass, 'h-auto py-2.5 resize-none')} />
      </div>

      <label className="flex items-center justify-between gap-4 rounded-lg border border-zinc-200 dark:border-white/10 px-3.5 py-3 cursor-pointer">
        <span>
          <span className="block text-sm font-medium text-zinc-800 dark:text-white">Mở cho người đọc đặt</span>
          <span className="block text-[11px] text-zinc-500 mt-0.5">Tắt để tạm ẩn gói. Lịch đã đặt không bị ảnh hưởng.</span>
        </span>
        <button type="button" role="switch" aria-checked={draft.active} aria-label="Mở cho người đọc đặt" onClick={() => set('active', !draft.active)}
          className={cn('relative shrink-0 w-9 h-5 rounded-full transition-colors', draft.active ? 'bg-brand' : 'bg-zinc-300 dark:bg-white/15')}>
          <span className={cn('absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform', draft.active && 'translate-x-4')} />
        </button>
      </label>
    </Dialog>
  );
}

/** The host's packages: readers pick one, then a start time. Changes are saved through `onChange`. */
export default function PackagesPanel({ packages, paymentReady, feePercent, onChange }: {
  packages: ConsultationPackage[];
  paymentReady: boolean;
  feePercent: number;
  onChange: (next: ConsultationPackage[], message: string) => void;
}) {
  const [editing, setEditing] = useState<{ pkg: ConsultationPackage; isNew: boolean } | null>(null);
  const add = () => setEditing({ isNew: true, pkg: { id: newPackageId(), name: '', durationMin: 30, price: 0, active: true } });

  return (
    <section className="ui-panel p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-semibold text-zinc-800 dark:text-white"><Package className="w-4 h-4 text-primary" /> Gói tư vấn</h2>
          <p className="text-xs text-zinc-500 mt-0.5">Người đọc chọn gói trước, rồi chọn giờ bắt đầu trong giờ rảnh của bạn.</p>
        </div>
        {packages.length > 0 && packages.length < MAX_PACKAGES && (
          <button type="button" onClick={add} className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg border border-zinc-300 dark:border-white/10 text-xs font-semibold text-zinc-700 dark:text-slate-200 hover:border-primary/50">
            <Plus className="w-3.5 h-3.5" /> Thêm gói
          </button>
        )}
      </div>

      {packages.length === 0 ? (
        <button type="button" onClick={add}
          className="mt-4 w-full rounded-xl border border-dashed border-primary/40 bg-primary/[0.03] px-4 py-6 text-sm text-primary font-semibold hover:bg-primary/[0.06] inline-flex items-center justify-center gap-1.5">
          <Plus className="w-4 h-4" /> Tạo gói đầu tiên, ví dụ “Hỏi nhanh · 30 phút”
        </button>
      ) : (
        <ul className="mt-4 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {packages.map(p => (
            <li key={p.id}>
              <button type="button" onClick={() => setEditing({ pkg: p, isNew: false })}
                className={cn('w-full h-full text-left rounded-xl border px-3.5 py-3 transition-colors hover:border-primary/50',
                  p.active ? 'border-zinc-200 dark:border-white/10 bg-surface dark:bg-white/[0.02]' : 'border-dashed border-zinc-300 dark:border-white/10 opacity-60')}>
                <span className="flex items-start justify-between gap-2">
                  <span className="text-sm font-semibold text-zinc-800 dark:text-white">{p.name}</span>
                  {!p.active && <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-zinc-500"><EyeOff className="w-3 h-3" /> Đang tắt</span>}
                </span>
                <span className="mt-1 flex items-center gap-2 text-xs text-zinc-500 tabular-nums">
                  <span className="inline-flex items-center gap-1"><Clock className="w-3 h-3" /> {p.durationMin} phút</span>
                  <span className={cn('font-semibold', p.price > 0 ? 'text-primary' : 'text-emerald-700 dark:text-emerald-400')}>{p.price > 0 ? formatVnd(p.price) : 'Miễn phí'}</span>
                </span>
                {p.description && <span className="mt-1.5 block text-[11px] text-zinc-500 line-clamp-2">{p.description}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}

      {editing && (
        <PackageDialog
          key={editing.pkg.id}
          value={editing.pkg}
          isNew={editing.isNew}
          paymentReady={paymentReady}
          feePercent={feePercent}
          onClose={() => setEditing(null)}
          onSave={p => {
            onChange(editing.isNew ? [...packages, p] : packages.map(x => (x.id === p.id ? p : x)), editing.isNew ? `Đã thêm gói “${p.name}”` : `Đã lưu gói “${p.name}”`);
            setEditing(null);
          }}
          onDelete={editing.isNew ? undefined : () => {
            if (!confirm(`Xóa gói “${editing.pkg.name}”? Lịch đã đặt với gói này vẫn giữ nguyên.`)) return;
            onChange(packages.filter(x => x.id !== editing.pkg.id), `Đã xóa gói “${editing.pkg.name}”`);
            setEditing(null);
          }}
        />
      )}
    </section>
  );
}
