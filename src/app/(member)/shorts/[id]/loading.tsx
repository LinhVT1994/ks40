export default function Loading() {
  return (
    <div className="grid h-[calc(100dvh-4rem)] place-items-center" aria-busy="true" aria-label="Đang tải Shorts">
      <div className="h-full animate-pulse bg-zinc-900 max-md:w-full md:my-4 md:h-[calc(100%-2rem)] md:aspect-[9/16] md:rounded-[28px] md:bg-zinc-200 md:dark:bg-zinc-800" />
    </div>
  );
}
