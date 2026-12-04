'use client';

import { useEffect, useState, useTransition } from 'react';
import { useSession } from 'next-auth/react';
import { completeOnboardingAction } from '@/features/onboarding/actions/onboarding';
import type { OccupationOption } from '@/features/onboarding/actions/onboarding';
import type { TopicItem } from '@/features/admin/actions/topic';
import OnboardingBusy from './OnboardingBusy';
import StepOccupation from './StepOccupation';
import StepCategories from './StepCategories';
import StepContributor, { type ContributorDraft } from './StepContributor';
import SuccessScreen from './SuccessScreen';

export type OnboardingData = {
  occupation: string | null;
  interestedTopics: string[];
};


export default function OnboardingWizard({ userName, canWrite = false, occupationOptions, topics }: {
  userName?: string;
  /** Writers skip the "write for Lenote?" step. */
  canWrite?: boolean;
  occupationOptions: OccupationOption[];
  topics: TopicItem[];
}) {
  const { update } = useSession();
  const [isPending, startTransition] = useTransition();
  // Steps: 1 role, 2 topics, 3 write for Lenote (not for writers); 4 is the done screen.
  const steps = canWrite ? 2 : 3;
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [contributor, setContributor] = useState<ContributorDraft>({ wants: null, topicIds: [], description: '' });
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<OnboardingData>({ occupation: null, interestedTopics: [] });

  // Forward slides the next step in from the right, back from the left.
  const [dir, setDir] = useState<'next' | 'prev'>('next');
  const goTo = (s: 1 | 2 | 3) => { setDir(s > step ? 'next' : 'prev'); setStep(s); };
  useEffect(() => { window.scrollTo({ top: 0, behavior: 'smooth' }); }, [step]);

  const handleComplete = () => {
    setError(null);
    startTransition(async () => {
      try {
        // A short minimum so the "personalising" moment reads as a step, not a flicker.
        const [res] = await Promise.all([
          completeOnboardingAction({
            occupation: data.occupation ?? 'OTHER',
            interestedTopics: data.interestedTopics,
            contributor: contributor.wants ? { topicIds: contributor.topicIds, description: contributor.description } : null,
          }),
          new Promise(resolve => setTimeout(resolve, 1500)),
        ]);
        if (!res.ok) { setError(res.error); return; }
        await update({ onboardingDone: true });
        setStep(4);
      } catch (err) {
        console.error('Failed to complete onboarding:', err);
        setError('Chưa lưu được lựa chọn của bạn. Thử lại nhé.');
      }
    });
  };

  const renderCard = (s: 1 | 2 | 3) => (
      <div className="ui-onboard-card">
      <div className="ui-onboard-progress" aria-label={`Bước ${s} trên ${steps}`}>
        <span className="text-sm font-medium text-muted">Bước {s}/{steps}</span>
        <div className="flex gap-1.5" aria-hidden="true">
          {Array.from({ length: steps }, (_, i) => (
            <span key={i} className={i < s ? 'is-done' : undefined} />
          ))}
        </div>
      </div>

      {/* Keyed so each step animates in. */}
      <div key={s} className={`ui-onboard-step is-${dir}`}>
        {s === 1 && (
          <StepOccupation
            value={data.occupation}
            onChange={v => setData(prev => ({ ...prev, occupation: v }))}
            onNext={() => goTo(2)}
            onSkip={() => goTo(2)}
            options={occupationOptions}
          />
        )}
        {s === 2 && (
          <StepCategories
            value={data.interestedTopics}
            onChange={v => setData(prev => ({ ...prev, interestedTopics: v }))}
            onBack={() => goTo(1)}
            onComplete={canWrite ? handleComplete : () => goTo(3)}
            onSkip={canWrite ? handleComplete : () => goTo(3)}
            completeLabel={canWrite ? 'Hoàn tất' : 'Tiếp tục'}
            isPending={isPending}
            error={canWrite ? error : null}
            topics={topics}
          />
        )}
        {s === 3 && (
          <StepContributor
            value={contributor}
            onChange={setContributor}
            onBack={() => goTo(2)}
            onComplete={handleComplete}
            isPending={isPending}
            error={error}
            topics={topics}
          />
        )}
      </div>
      </div>
  );

  if (step === 4) return <SuccessScreen userName={userName} applied={!!contributor.wants} />;

  return (
    <>
    {/* Outside the card: the card's backdrop blur would otherwise trap the full-screen overlay inside it. */}
    {isPending && <OnboardingBusy />}
    {renderCard(step)}
    </>
  );
}
