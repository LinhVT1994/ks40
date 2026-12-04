import LoadingMark from '@/components/shared/LoadingMark';
import LoaderWordmark from '@/components/shared/LoaderWordmark';

/**
 * Covers the whole screen while the onboarding choices are saved. Same look and motion as the
 * app's loading screen (app/loading.tsx), with a caption saying what is happening.
 */
export default function OnboardingBusy() {
  return (
    <div className="ui-loader ui-onboard-busy" role="status" aria-live="polite">
      <div className="ui-loader-mesh" aria-hidden="true"><i /><i /><i /></div>
      <div className="ui-loader-body">
        <div className="ui-loader-float" aria-hidden="true"><LoadingMark size={64} /></div>
        <div className="ui-loader-shadow" aria-hidden="true" />
        <LoaderWordmark />
        <p className="ui-loader-caption">Đang cá nhân hoá cho bạn<span aria-hidden="true"><i>.</i><i>.</i><i>.</i></span></p>
      </div>
    </div>
  );
}
