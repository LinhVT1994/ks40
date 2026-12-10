export default function Loading() {
  return (
    <div className="mx-auto w-full max-w-[1320px] p-4 md:px-8 md:py-6 2xl:max-w-[1440px]" aria-busy="true" aria-label="Đang tải Shorts">
      <div className="mb-5 h-8 w-40 animate-pulse rounded-lg bg-zinc-200 dark:bg-zinc-800" />
      <div className="grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
        {Array.from({ length: 12 }, (_, i) => (
          <div key={i} className="aspect-[9/16] animate-pulse rounded-2xl bg-zinc-200 dark:bg-zinc-800" />
        ))}
      </div>
    </div>
  );
}
