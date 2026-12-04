import { auth } from '@/auth';
import OnboardingWizard from '@/features/onboarding/components/OnboardingWizard';
import { getOccupationOptionsAction } from '@/features/onboarding/actions/onboarding';
import { getEnabledTopicsAction } from '@/features/admin/actions/topic';

/** Who may see this page (signed in, not yet onboarded) is decided in auth.config.ts, before it renders. */
export default async function OnboardingPage() {
  const [session, occupationOptions, topics] = await Promise.all([
    auth(),
    getOccupationOptionsAction(),
    getEnabledTopicsAction(),
  ]);

  return (
    <OnboardingWizard userName={session?.user?.name ?? undefined} canWrite={session?.user?.canWrite === true || session?.user?.role === 'ADMIN'}
      occupationOptions={occupationOptions} topics={topics} />
  );
}
