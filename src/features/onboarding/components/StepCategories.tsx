'use client';

import { useMemo } from 'react';
import { ArrowLeft, Check } from 'lucide-react';
import type { TopicItem } from '@/features/admin/actions/topic';

interface Props {
  value: string[];
  onChange: (v: string[]) => void;
  onBack: () => void;
  onComplete: () => void;
  onSkip: () => void;
  isPending: boolean;
  /** Main button text: "Hoàn tất" when this is the last step, "Tiếp tục" otherwise. */
  completeLabel?: string;
  error?: string | null;
  topics: TopicItem[];
}

export default function StepCategories({ value, onChange, onBack, onComplete, onSkip, isPending, completeLabel = 'Hoàn tất', error, topics }: Props) {
  /** Each top-level topic with the topics you can pick under it (itself, when it has none). */
  const groups = useMemo(() => {
    const parents = topics.filter(t => !t.parentId);
    return parents
      .map(p => {
        const children = topics.filter(c => c.parentId === p.id);
        return { ...p, picks: children.length > 0 ? children : [p] };
      })
      .filter(g => g.picks.length > 1 || g.picks[0].id !== g.id || (g._count?.articles ?? 0) > 0);
  }, [topics]);

  const toggle = (id: string) => onChange(value.includes(id) ? value.filter(v => v !== id) : [...value, id]);

  const toggleGroup = (ids: string[]) => {
    const all = ids.every(id => value.includes(id));
    onChange(all ? value.filter(id => !ids.includes(id)) : [...value, ...ids.filter(id => !value.includes(id))]);
  };

  return (
    <div>
      <h1 className="ui-onboard-title">Bạn quan tâm gì?</h1>
      <p className="ui-onboard-lead">Chọn vài chủ đề bạn muốn đọc. Bạn có thể đổi lại bất cứ lúc nào trong cài đặt.</p>

      <div className="ui-onboard-topics mt-7">
        {groups.map(g => {
          const ids = g.picks.map(p => p.id);
          const picked = ids.filter(id => value.includes(id)).length;
          const all = picked === ids.length;
          return (
            <section key={g.id}>
              <div className="mb-2.5 flex items-center justify-between gap-3">
                <h2 className="flex items-center gap-2 text-[15px] font-semibold text-ink">
                  {g.emoji && <span aria-hidden="true">{g.emoji}</span>}{g.label}
                  {picked > 0 && <span className="text-[13px] font-medium text-[var(--color-primary)]">· {picked}</span>}
                </h2>
                {ids.length > 1 && (
                  <button type="button" onClick={() => toggleGroup(ids)} className="text-[13px] font-medium text-[var(--color-primary)] hover:underline">
                    {all ? 'Bỏ chọn' : 'Chọn tất cả'}
                  </button>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                {g.picks.map(t => {
                  const active = value.includes(t.id);
                  return (
                    <button key={t.id} type="button" aria-pressed={active} onClick={() => toggle(t.id)} className="ui-onboard-chip">
                      {active && <Check className="h-3.5 w-3.5" strokeWidth={3} aria-hidden="true" />}
                      {t.id === g.id && t.emoji ? `${t.emoji} ${t.label}` : t.label}
                    </button>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>

      {error && <p role="alert" className="mt-4 text-sm text-rose-600">{error}</p>}

      <div className="ui-onboard-actions">
        <button type="button" onClick={onBack} disabled={isPending} className="ui-pill ui-pill-glass">
          <ArrowLeft className="h-4 w-4" /> Quay lại
        </button>
        <div className="flex items-center gap-4">
          <button type="button" onClick={onSkip} disabled={isPending} className="ui-onboard-later">Để sau</button>
          <button type="button" onClick={onComplete} disabled={value.length === 0 || isPending} className="ui-pill ui-pill-primary min-w-[9rem]">
            {completeLabel}{value.length > 0 ? ` (${value.length})` : ''}
          </button>
        </div>
      </div>
    </div>
  );
}
