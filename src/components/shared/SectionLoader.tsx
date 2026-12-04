import LoadingMark from './LoadingMark';

/**
 * Loading state for one section of the site (the header and sidebar stay in place):
 * the folding Lenote mark, floating over a soft shadow, with a short caption that says what is loading.
 */
export default function SectionLoader({ label = 'Đang tải', compact = false }: { label?: string; /** Shorter block, for a list refreshing inside a page. */ compact?: boolean }) {
  return (
    <div className={compact ? 'ui-section-loader is-compact' : 'ui-section-loader'} role="status" aria-live="polite">
      <div className="ui-loader-float" aria-hidden="true"><LoadingMark size={48} /></div>
      <div className="ui-loader-shadow" aria-hidden="true" />
      <p className="ui-loader-caption">{label}<span aria-hidden="true"><i>.</i><i>.</i><i>.</i></span></p>
    </div>
  );
}
