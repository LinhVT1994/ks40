import LoadingMark from '@/components/shared/LoadingMark';
import LoaderWordmark from '@/components/shared/LoaderWordmark';

/**
 * Full-screen Lenote loader. The mark floats on its own and its folded corner keeps opening and
 * folding back like a page being turned; the wordmark and slogans take turns below. Pure CSS;
 * it fades in after a short delay so quick loads never flash it.
 */
export default function AppLoader({ caption = 'Đang mở Lenote' }: { caption?: string }) {
  return (
    <div className="ui-loader" role="status" aria-live="polite">
      <div className="ui-loader-mesh" aria-hidden="true"><i /><i /><i /></div>
      <div className="ui-loader-body">
        <div className="ui-loader-float" aria-hidden="true">
          <LoadingMark size={64} />
        </div>
        <div className="ui-loader-shadow" aria-hidden="true" />
        <LoaderWordmark />
        <p className="ui-loader-caption">{caption}<span aria-hidden="true"><i>.</i><i>.</i><i>.</i></span></p>
      </div>
    </div>
  );
}
