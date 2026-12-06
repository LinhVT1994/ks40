import Bone from '@/components/shared/Bone';
import { cn } from '@/lib/utils';
import { BRAIN_PAGE, BRAIN_PAGE_WIDE } from './BrainShell';

/*
 * Loading skeletons for the Brain pages (each route's loading.tsx). They follow the real page's layout
 * (same container, panels and sizes) so nothing jumps when the content streams in.
 */

/** The page frame, announced to screen readers as loading. */
function Frame({ wide, label, children }: { wide?: boolean; label: string; children: React.ReactNode }) {
  return (
    <div className={wide ? BRAIN_PAGE_WIDE : BRAIN_PAGE} role="status" aria-busy="true" aria-label={label}>
      <span className="sr-only">{label}</span>
      {children}
    </div>
  );
}

/** Eyebrow / back link, title and one line under it. */
function Heading({ title = 'w-64', sub = 'w-96', eyebrow = true }: { title?: string; sub?: string; eyebrow?: boolean }) {
  return (
    <>
      {eyebrow && <Bone className="mb-5 h-4 w-24" />}
      <Bone className={cn('h-8 max-w-full', title)} />
      <Bone className={cn('mt-3 h-4 max-w-full', sub)} />
    </>
  );
}

/** A row of a list in a panel: title and a meta line. */
function Row({ i, action }: { i: number; action?: boolean }) {
  return (
    <li className="ui-panel flex items-center gap-3 px-4 py-3.5">
      <div className="min-w-0 flex-1">
        <Bone className={cn('h-4', ['w-2/3', 'w-1/2', 'w-3/5', 'w-2/5'][i % 4])} />
        <Bone className="mt-2 h-3 w-1/3" />
      </div>
      {action && <Bone className="h-8 w-8 shrink-0 rounded-full" />}
    </li>
  );
}

/** brain.lenote.dev: stats, search, project cards. */
export function HomeSkeleton() {
  return (
    <Frame label="Đang tải dự án">
      <Heading title="w-72" sub="w-[32rem]" />
      <div className="mb-8 mt-8 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {Array.from({ length: 5 }, (_, i) => (
          <div key={i} className="ui-panel px-4 py-3"><Bone className="h-3 w-16" /><Bone className="mt-2 h-4 w-24" /></div>
        ))}
      </div>
      <div className="mb-5 flex flex-wrap gap-3">
        <Bone className="h-10 w-full rounded-full sm:w-80" />
        <Bone className="h-10 w-32 rounded-full" />
      </div>
      <ul className="grid gap-3 sm:grid-cols-2">
        {Array.from({ length: 6 }, (_, i) => (
          <li key={i} className="ui-panel p-5">
            <Bone className={cn('h-5', i % 2 ? 'w-1/2' : 'w-2/3')} />
            <Bone className="mt-2 h-3 w-28" />
            <div className="mt-5 flex gap-4"><Bone className="h-3 w-16" /><Bone className="h-3 w-20" /><Bone className="h-3 w-14" /></div>
          </li>
        ))}
      </ul>
    </Frame>
  );
}

/** A project: title, counts, the tab bar and a list. */
export function ProjectSkeleton() {
  return (
    <Frame label="Đang tải dự án">
      <Heading title="w-80" sub="w-[28rem]" />
      <Bone className="mb-6 mt-6 h-10 w-full max-w-[38rem] rounded-full" />
      <ul className="space-y-2">{Array.from({ length: 7 }, (_, i) => <Row key={i} i={i} action />)}</ul>
    </Frame>
  );
}

/** A chat session: title, buttons, then the conversation. */
export function SessionSkeleton() {
  return (
    <Frame label="Đang tải phiên chat">
      <Heading title="w-[26rem]" sub="w-80" />
      <div className="mb-8 mt-4 flex gap-2"><Bone className="h-9 w-44 rounded-full" /><Bone className="h-9 w-36 rounded-full" /></div>
      <Bone className="mb-8 h-4 w-48" />
      <ul className="space-y-5">
        {Array.from({ length: 4 }, (_, i) => (
          <li key={i} className="flex items-start gap-3">
            <Bone className="h-8 w-8 shrink-0 rounded-full" />
            <div className="ui-panel min-w-0 flex-1 p-4">
              <Bone className="h-3 w-32" />
              <Bone className="mt-3 h-3.5 w-full" />
              <Bone className="mt-2 h-3.5 w-11/12" />
              {i % 2 === 1 && <Bone className="mt-2 h-3.5 w-3/5" />}
            </div>
          </li>
        ))}
      </ul>
    </Frame>
  );
}

/** All files: title and tools, type chips, a grid of files. */
export function FilesSkeleton() {
  return (
    <Frame label="Đang tải file">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div><Bone className="h-7 w-24" /><Bone className="mt-2 h-4 w-56" /></div>
        <div className="flex gap-2"><Bone className="h-9 w-56 rounded-full" /><Bone className="h-9 w-20 rounded-full" /></div>
      </div>
      <div className="mt-6 flex gap-1.5 overflow-hidden">
        {['w-20', 'w-24', 'w-20', 'w-28', 'w-20', 'w-24'].map((w, i) => <Bone key={i} className={cn('h-9 shrink-0 rounded-full', w)} />)}
      </div>
      <Bone className="mt-5 h-12 w-full rounded-2xl" />
      <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
        {Array.from({ length: 10 }, (_, i) => (
          <div key={i} className="ui-panel overflow-hidden p-0">
            <Bone className="aspect-[4/3] w-full rounded-none" />
            <div className="p-3"><Bone className="h-3.5 w-3/4" /><Bone className="mt-2 h-3 w-1/2" /></div>
          </div>
        ))}
      </div>
    </Frame>
  );
}

/** Memory: title and search, the filter rail, the ask box and the list. */
export function MemorySkeleton() {
  return (
    <Frame label="Đang tải memory">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div><Bone className="h-7 w-32" /><Bone className="mt-2 h-4 w-[30rem] max-w-full" /></div>
        <Bone className="h-9 w-64 rounded-full" />
      </div>
      <div className="mt-7 grid gap-8 lg:grid-cols-[220px_minmax(0,1fr)]">
        <aside className="hidden space-y-6 lg:block">
          {[4, 3, 5].map((n, g) => (
            <div key={g} className="space-y-2.5 px-2.5">
              <Bone className="h-3 w-20" />
              {Array.from({ length: n }, (_, i) => <Bone key={i} className={cn('h-4', i % 2 ? 'w-28' : 'w-36')} />)}
            </div>
          ))}
        </aside>
        <section className="min-w-0 space-y-4">
          <Bone className="h-12 w-full rounded-2xl" />
          <Bone className="h-28 w-full rounded-2xl" />
          {Array.from({ length: 5 }, (_, i) => (
            <div key={i} className="ui-panel p-5">
              <div className="flex items-center gap-2"><Bone className="h-5 w-16 rounded-full" /><Bone className={cn('h-4', i % 2 ? 'w-1/3' : 'w-1/2')} /></div>
              <Bone className="mt-3 h-3.5 w-full" />
              <Bone className="mt-2 h-3.5 w-4/5" />
            </div>
          ))}
        </section>
      </div>
    </Frame>
  );
}

/** One memory: back link, the content and the side panels. */
export function MemoryDetailSkeleton() {
  const panel = (lines: number, key?: number) => (
    <section key={key} className="ui-panel p-5">
      <Bone className="mb-4 h-4 w-36" />
      {Array.from({ length: lines }, (_, i) => <Bone key={i} className={cn('mt-2 h-3.5', ['w-full', 'w-11/12', 'w-4/5', 'w-2/3'][i % 4])} />)}
    </section>
  );
  return (
    <Frame label="Đang tải memory">
      <Bone className="h-4 w-24" />
      <div className="mt-4 grid gap-6 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-6">
          <section className="ui-panel p-6">
            <div className="flex gap-2"><Bone className="h-5 w-20 rounded-full" /><Bone className="h-5 w-24 rounded-full" /></div>
            <Bone className="mt-4 h-7 w-3/4" />
            {Array.from({ length: 6 }, (_, i) => <Bone key={i} className={cn('mt-3 h-3.5', i === 5 ? 'w-1/2' : 'w-full')} />)}
          </section>
          {panel(4)}
        </div>
        <aside className="min-w-0 space-y-6">{[5, 3].map((n, i) => panel(n, i))}</aside>
      </div>
    </Frame>
  );
}

/** A canvas with the dot grid of the brain maps, and a side panel. */
function Canvas({ className }: { className?: string }) {
  return (
    <div className="ui-panel relative overflow-hidden p-0">
      <div className={cn('grid w-full place-items-center [background-image:radial-gradient(circle,rgb(113_113_122/0.16)_1px,transparent_1.2px)] [background-size:24px_24px] dark:[background-image:radial-gradient(circle,rgb(148_163_184/0.12)_1px,transparent_1.2px)]', className)}>
        <span className="relative grid h-24 w-24 place-items-center">
          <span className="absolute inset-0 animate-ping rounded-full bg-violet-500/10 [animation-duration:2s]" />
          <span className="h-10 w-10 animate-pulse rounded-full bg-violet-500/25" />
        </span>
      </div>
    </div>
  );
}

function SidePanel({ className }: { className?: string }) {
  return (
    <aside className={cn('ui-panel flex flex-col gap-3 p-4', className)}>
      <Bone className="h-9 w-full rounded-full" />
      <Bone className="mt-2 h-3 w-24" />
      {Array.from({ length: 8 }, (_, i) => (
        <div key={i} className="flex items-center gap-2.5">
          <Bone className="h-6 w-6 shrink-0 rounded-full" />
          <Bone className={cn('h-3.5', ['w-3/4', 'w-1/2', 'w-2/3', 'w-3/5'][i % 4])} />
        </div>
      ))}
    </aside>
  );
}

/** The brain map: the canvas fills the window, the panel on the right. */
export function MapSkeleton() {
  return (
    <Frame wide label="Đang vẽ bộ não">
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
        <Canvas className="h-[max(480px,calc(100dvh-124px))] lg:h-[calc(100dvh-24px)]" />
        <SidePanel className="lg:h-[calc(100dvh-24px)]" />
      </div>
    </Frame>
  );
}

/** Brain → Quản trị: heading, then the atlas and its side column, full height. */
export function AdminSkeleton() {
  return (
    <div className="flex w-full flex-col gap-4 p-3 lg:h-full lg:p-5" role="status" aria-busy="true" aria-label="Đang tải Brain toàn hệ thống">
      <span className="sr-only">Đang tải Brain toàn hệ thống</span>
      <div className="flex shrink-0 flex-wrap items-end justify-between gap-3 px-1">
        <div><Bone className="h-7 w-48" /><Bone className="mt-2 h-4 w-[34rem] max-w-full" /></div>
        <Bone className="h-9 w-44 rounded-full" />
      </div>
      <div className="grid min-h-0 flex-1 gap-4 lg:grid-cols-[minmax(0,1fr)_320px] lg:grid-rows-[minmax(0,1fr)]">
        <Canvas className="h-[520px] lg:h-full" />
        <aside className="ui-panel flex flex-col gap-3 p-4 lg:h-full">
          <Bone className="h-3 w-24" />
          <div className="grid grid-cols-2 gap-2">
            {Array.from({ length: 5 }, (_, i) => <Bone key={i} className={cn('h-12 rounded-xl', i === 4 && 'col-span-2')} />)}
          </div>
          <Bone className="mt-2 h-3 w-32" />
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="flex items-center gap-2.5">
              <Bone className="h-6 w-6 shrink-0 rounded-full" />
              <div className="flex-1"><Bone className="h-3.5 w-2/3" /><Bone className="mt-1.5 h-2.5 w-1/2" /></div>
            </div>
          ))}
        </aside>
      </div>
    </div>
  );
}
