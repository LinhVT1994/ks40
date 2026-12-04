'use client';

import { ArrowRight, Check } from 'lucide-react';
import type { OccupationOption } from '@/features/onboarding/actions/onboarding';

interface Props {
  value: string | null;
  onChange: (v: string) => void;
  onNext: () => void;
  onSkip: () => void;
  options: OccupationOption[];
}

export default function StepOccupation({ value, onChange, onNext, onSkip, options }: Props) {
  return (
    <div>
      <h1 className="ui-onboard-title">Bạn đang làm gì?</h1>
      <p className="ui-onboard-lead">Chọn vai trò gần nhất với bạn, Lenote sẽ gợi ý bài viết và lộ trình học phù hợp.</p>

      <div role="radiogroup" aria-label="Vai trò" className="mt-7 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        {options.map(({ value: v, label, emoji, description }) => {
          const active = value === v;
          return (
            <button key={v} type="button" role="radio" aria-checked={active} onClick={() => onChange(v)}
              className="ui-onboard-option">
              <span className="ui-onboard-emoji" aria-hidden="true">{emoji ?? '👤'}</span>
              <span className="min-w-0 flex-1 text-left">
                <span className="block text-[15px] font-semibold leading-snug text-ink">{label}</span>
                {description && <span className="mt-0.5 block text-[13px] leading-snug text-muted">{description}</span>}
              </span>
              <span className="ui-onboard-tick" aria-hidden="true"><Check className="h-3 w-3" strokeWidth={3.5} /></span>
            </button>
          );
        })}
      </div>

      <div className="ui-onboard-actions">
        <button type="button" onClick={onSkip} className="ui-onboard-later">Để sau</button>
        <button type="button" onClick={onNext} disabled={!value} className="ui-pill ui-pill-primary min-w-[9rem]">
          Tiếp tục <ArrowRight className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
