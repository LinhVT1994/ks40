'use client';

import { ArrowLeft, Check } from 'lucide-react';
import type { TopicItem } from '@/features/admin/actions/topic';
import { CONTRIBUTOR_LIMITS } from '../lib/contributor';

export type ContributorDraft = { wants: boolean | null; topicIds: string[]; description: string };

interface Props {
  value: ContributorDraft;
  onChange: (v: ContributorDraft) => void;
  onBack: () => void;
  onComplete: () => void;
  isPending: boolean;
  error?: string | null;
  topics: TopicItem[];
}

/** Whether the draft can be sent: a "no", or a "yes" with at least one field (the description is optional). */
export function contributorReady(v: ContributorDraft) {
  if (v.wants === null) return false;
  if (!v.wants) return true;
  return v.topicIds.length > 0 && v.description.trim().length <= CONTRIBUTOR_LIMITS.maxDescription;
}

export default function StepContributor({ value, onChange, onBack, onComplete, isPending, error, topics }: Props) {
  const fields = topics.filter(t => !t.parentId);
  const set = (patch: Partial<ContributorDraft>) => onChange({ ...value, ...patch });
  const len = value.description.trim().length;
  const full = value.topicIds.length >= CONTRIBUTOR_LIMITS.maxFields;

  const toggleField = (id: string) => {
    if (value.topicIds.includes(id)) set({ topicIds: value.topicIds.filter(t => t !== id) });
    else if (!full) set({ topicIds: [...value.topicIds, id] });
  };

  const choices = [
    { wants: true, emoji: '✍️', label: 'Có, tôi muốn viết', hint: 'Chia sẻ kinh nghiệm của bạn với cộng đồng' },
    { wants: false, emoji: '📖', label: 'Để sau, giờ tôi chỉ đọc', hint: 'Bạn có thể đăng ký bất cứ lúc nào' },
  ];

  return (
    <div>
      <h1 className="ui-onboard-title">Viết cho Lenote?</h1>
      <p className="ui-onboard-lead">Lenote đang tìm cộng tác viên viết bài. Đăng ký, quản trị viên sẽ xem và cấp quyền đăng bài cho bạn.</p>

      <div role="radiogroup" aria-label="Đăng ký cộng tác viên" className="mt-7 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        {choices.map(c => (
          <button key={String(c.wants)} type="button" role="radio" aria-checked={value.wants === c.wants}
            onClick={() => set({ wants: c.wants })} className="ui-onboard-option">
            <span className="ui-onboard-emoji" aria-hidden="true">{c.emoji}</span>
            <span className="min-w-0 flex-1 text-left">
              <span className="block text-[15px] font-semibold leading-snug text-ink">{c.label}</span>
              <span className="mt-0.5 block text-[13px] leading-snug text-muted">{c.hint}</span>
            </span>
            <span className="ui-onboard-tick" aria-hidden="true"><Check className="h-3 w-3" strokeWidth={3.5} /></span>
          </button>
        ))}
      </div>

      {value.wants && (
        <div className="mt-7 space-y-6 animate-in fade-in slide-in-from-top-1 duration-300">
          <fieldset>
            <legend className="mb-2.5 flex w-full items-center justify-between text-[15px] font-semibold text-ink">
              Lĩnh vực bạn muốn viết
              <span className="text-[13px] font-medium text-muted">Tối đa {CONTRIBUTOR_LIMITS.maxFields}</span>
            </legend>
            <div className="flex flex-wrap gap-2">
              {fields.map(f => {
                const active = value.topicIds.includes(f.id);
                return (
                  <button key={f.id} type="button" aria-pressed={active} disabled={!active && full}
                    onClick={() => toggleField(f.id)} className="ui-onboard-chip disabled:opacity-40">
                    {active && <Check className="h-3.5 w-3.5" strokeWidth={3} aria-hidden="true" />}
                    {f.emoji ? `${f.emoji} ${f.label}` : f.label}
                  </button>
                );
              })}
            </div>
          </fieldset>

          <div>
            <label htmlFor="contributor-desc" className="mb-2.5 flex items-center justify-between text-[15px] font-semibold text-ink">
              <span>Mô tả công việc của bạn <span className="font-normal text-muted">(không bắt buộc)</span></span>
              <span className="text-[13px] font-medium tabular-nums text-muted">
                {len}/{CONTRIBUTOR_LIMITS.maxDescription}
              </span>
            </label>
            <textarea id="contributor-desc" rows={4} maxLength={CONTRIBUTOR_LIMITS.maxDescription}
              value={value.description} onChange={e => set({ description: e.target.value })}
              placeholder="Ví dụ: Kỹ sư kết cấu 5 năm, làm BIM cho nhà cao tầng. Muốn viết về Revit và quy trình phối hợp giữa các bộ môn."
              className="ui-input ui-onboard-textarea" />
            <p className="mt-1.5 text-[13px] text-muted">Bạn đang làm gì, kinh nghiệm bao lâu, muốn chia sẻ điều gì. Viết vài dòng giúp quản trị viên duyệt nhanh hơn.</p>
          </div>
        </div>
      )}

      {error && <p role="alert" className="mt-4 text-sm text-rose-600">{error}</p>}

      <div className="ui-onboard-actions">
        <button type="button" onClick={onBack} disabled={isPending} className="ui-pill ui-pill-glass">
          <ArrowLeft className="h-4 w-4" /> Quay lại
        </button>
        <button type="button" onClick={onComplete} disabled={!contributorReady(value) || isPending} className="ui-pill ui-pill-primary min-w-[9rem]">
          {value.wants ? 'Gửi đăng ký & hoàn tất' : 'Hoàn tất'}
        </button>
      </div>
    </div>
  );
}
