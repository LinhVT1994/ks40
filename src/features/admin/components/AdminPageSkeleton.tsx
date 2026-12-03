/** Loading state for Studio pages: same header height, width and cards as the real pages. */
export default function AdminPageSkeleton({ stats = true, rows = 8 }: { stats?: boolean; rows?: number }) {
  const bar = 'rounded-full bg-ink/[0.07]';
  return (
    <div aria-busy="true" aria-label="Đang tải">
      <div className="ui-admin-header sticky top-0 z-30 flex h-14 items-center justify-between px-4 md:px-8">
        <div className={`h-3.5 w-40 ${bar}`} />
        <div className="flex items-center gap-3">
          <div className={`hidden h-9 w-56 md:block ${bar}`} />
          <div className={`h-8 w-8 ${bar}`} />
          <div className={`h-8 w-8 ${bar}`} />
        </div>
      </div>
      <div className="mx-auto w-full max-w-[1400px] flex-1 space-y-6 p-4 animate-pulse md:space-y-8 md:p-6 lg:p-8">
        <div className="flex items-end justify-between gap-4">
          <div className="space-y-3">
            <div className={`h-8 w-64 ${bar}`} />
            <div className={`h-3.5 w-80 max-w-full ${bar} opacity-70`} />
          </div>
          <div className={`hidden h-10 w-36 sm:block ${bar}`} />
        </div>

        {stats && (
          <div className="grid grid-cols-2 gap-3 md:gap-5 xl:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="ui-admin-card px-5 py-4 md:px-6 md:py-5">
                <div className={`h-3 w-24 ${bar} opacity-70`} />
                <div className={`mt-3 h-9 w-20 ${bar}`} />
              </div>
            ))}
          </div>
        )}

        <div className="ui-admin-card overflow-hidden">
          <div className="flex gap-3 border-b border-card-line px-6 py-4">
            <div className={`h-9 max-w-sm flex-1 ${bar} opacity-70`} />
            <div className={`h-9 w-28 ${bar} opacity-70`} />
          </div>
          {Array.from({ length: rows }).map((_, i) => (
            <div key={i} className="flex items-center gap-4 border-b border-card-line/60 px-6 py-3.5 last:border-0">
              <div className="aspect-[16/10] w-16 shrink-0 rounded-[10px] bg-ink/[0.06]" />
              <div className="min-w-0 flex-1 space-y-2">
                <div className={`h-3.5 ${bar}`} style={{ width: `${55 - (i % 3) * 10}%` }} />
                <div className={`h-3 w-1/4 ${bar} opacity-60`} />
              </div>
              <div className={`hidden h-3.5 w-20 md:block ${bar} opacity-60`} />
              <div className={`h-3.5 w-16 ${bar} opacity-60`} />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
