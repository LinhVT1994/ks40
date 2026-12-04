'use client';

import { useMemo, useState } from 'react';
import { Settings2 } from 'lucide-react';
import { Dialog, FieldLabel, GhostButton, PrimaryButton, Select, fieldClass } from './dialog-ui';
import { cn } from '@/lib/utils';

export type GeneralSettings = { enabled: boolean; timezone: string; intro: string };

function timeZones(current: string) {
  const list = typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : [];
  return list.includes(current) ? list : [current, ...list];
}

/** Account-level consultation options only: accept bookings or not, time zone, intro (prices live on packages). */
export default function ConsultationSettingsDialog({ value, saving, canEnable, onSave, onClose }: {
  value: GeneralSettings;
  saving: boolean;
  /** Why bookings can't be turned on yet (no availability or package), or null when they can. */
  canEnable: string | null;
  onSave: (v: GeneralSettings) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<GeneralSettings>(value);
  const zones = useMemo(() => timeZones(draft.timezone), [draft.timezone]);
  const zoneNow = useMemo(() => new Date().toLocaleTimeString('vi-VN', { timeZone: draft.timezone, hour: '2-digit', minute: '2-digit', hour12: false }), [draft.timezone]);
  const set = <K extends keyof GeneralSettings>(k: K, v: GeneralSettings[K]) => setDraft(d => ({ ...d, [k]: v }));
  const blocked = !value.enabled && draft.enabled && canEnable;

  return (
    <Dialog titleId="cs-title" title="Cài đặt tư vấn" icon={<Settings2 />} onClose={onClose} size="lg"
      footer={<>
        <span />
        <div className="flex items-center gap-1.5">
          <GhostButton onClick={onClose}>Hủy</GhostButton>
          <PrimaryButton disabled={saving || !!blocked} onClick={() => onSave(draft)}>Lưu cài đặt</PrimaryButton>
        </div>
      </>}>

      <div className="flex items-center justify-between gap-4 rounded-lg border border-zinc-200 dark:border-white/10 px-3.5 py-3">
        <div>
          <p className="text-sm font-medium text-zinc-800 dark:text-white">Cho phép nhận đặt lịch</p>
          <p className="text-[11px] text-zinc-500 mt-0.5">Hiện nút “Đặt lịch tư vấn” trên trang cá nhân của bạn.</p>
        </div>
        <button type="button" role="switch" aria-checked={draft.enabled} aria-label="Cho phép nhận đặt lịch" onClick={() => set('enabled', !draft.enabled)}
          className={cn('relative shrink-0 w-9 h-5 rounded-full transition-colors', draft.enabled ? 'bg-brand' : 'bg-zinc-300 dark:bg-white/15')}>
          <span className={cn('absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform', draft.enabled && 'translate-x-4')} />
        </button>
      </div>
      {blocked && <p className="-mt-2 text-[11px] text-rose-600">{canEnable}</p>}

      <div>
        <FieldLabel htmlFor="c-tz" hint={`· bây giờ ${zoneNow}`}>Múi giờ của lịch</FieldLabel>
        <Select id="c-tz" value={draft.timezone} onChange={e => set('timezone', e.target.value)}>
          {zones.map(z => <option key={z} value={z}>{z}</option>)}
        </Select>
        {draft.timezone !== value.timezone && (
          <p className="mt-1.5 text-[11px] rounded-lg px-3 py-2 bg-amber-50 text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">Giờ rảnh sẽ được hiểu theo múi giờ mới (ví dụ 20:00 giờ {draft.timezone}). Lịch hẹn đã đặt không bị ảnh hưởng.</p>
        )}
      </div>

      <div>
        <FieldLabel htmlFor="c-intro" hint="(hiện khi người đọc đặt lịch)">Lời giới thiệu</FieldLabel>
        <textarea id="c-intro" rows={3} maxLength={500} value={draft.intro} onChange={e => set('intro', e.target.value)} aria-label="Bạn có thể giúp gì?"
          placeholder="Ví dụ: Mình có thể tư vấn về Revit, tổ chức mô hình BIM và lộ trình học cho người mới bắt đầu."
          className={cn(fieldClass, 'h-auto py-2.5 resize-none')} />
        <p className="mt-1 text-right text-[10px] text-zinc-400">{draft.intro.length}/500</p>
      </div>
    </Dialog>
  );
}
