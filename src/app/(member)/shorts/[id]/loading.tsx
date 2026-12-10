export default function Loading() {
  return (
    <div className="mx-auto flex w-full max-w-[1320px] flex-col gap-6 p-4 md:px-8 md:py-6 lg:flex-row lg:gap-8 2xl:max-w-[1440px]" aria-busy="true" aria-label="Đang tải Short">
      <div className="mx-auto aspect-[9/16] w-full max-w-[420px] animate-pulse rounded-[24px] bg-zinc-200 sm:h-[min(calc(100dvh-8rem),760px)] sm:w-auto lg:mx-0 dark:bg-zinc-800" />
      <div className="flex-1 space-y-4">
        <div className="h-8 w-2/3 animate-pulse rounded-lg bg-zinc-200 dark:bg-zinc-800" />
        <div className="h-4 w-1/2 animate-pulse rounded bg-zinc-200 dark:bg-zinc-800" />
        <div className="h-10 w-48 animate-pulse rounded-full bg-zinc-200 dark:bg-zinc-800" />
      </div>
    </div>
  );
}
