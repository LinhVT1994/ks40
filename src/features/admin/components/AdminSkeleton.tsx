import AdminHeader from './AdminHeader';
import Bone from '@/components/shared/Bone';
import { cn } from '@/lib/utils';

/*
 * Loading skeletons for the Studio pages (each route's loading.tsx). The real header bar is drawn with the
 * page's breadcrumb, and the body follows the page's layout: title, stat cards, tabs, toolbar, then a table,
 * a form, an editor or the Brain atlas. Nothing jumps when the content streams in.
 */

type Crumb = { label: string; href?: string };
const STUDIO: Crumb = { label: 'Studio', href: '/admin/overview' };
/** Breadcrumb Studio › ...labels (the last one is the current page). */
export const crumbs = (...labels: (string | Crumb)[]): Crumb[] => [STUDIO, ...labels.map(l => (typeof l === 'string' ? { label: l } : l))];

const PAGE = 'mx-auto w-full max-w-[1400px] flex-1 p-4 md:p-6 lg:p-8 space-y-6';
const CARD = 'ui-admin-card';
const W = ['w-2/3', 'w-1/2', 'w-3/5', 'w-2/5', 'w-3/4'];

function Shell({ breadcrumb, label, children, page = PAGE, header = true }: { breadcrumb?: Crumb[]; label: string; children: React.ReactNode; page?: string; header?: boolean }) {
  return (
    <>
      {header && <AdminHeader breadcrumb={breadcrumb} />}
      <div className={page} role="status" aria-busy="true" aria-label={label}>
        <span className="sr-only">{label}</span>
        {children}
      </div>
    </>
  );
}

function Title({ action, wide }: { action?: boolean; wide?: boolean }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div><Bone className={cn('h-7', wide ? 'w-72' : 'w-56')} /><Bone className="mt-2.5 h-4 w-80 max-w-full" /></div>
      {action && <Bone className="h-10 w-40 rounded-full" />}
    </div>
  );
}

function Stats({ n }: { n: number }) {
  return (
    <div className={cn('grid grid-cols-2 gap-4', n >= 5 ? 'lg:grid-cols-5' : 'lg:grid-cols-4')}>
      {Array.from({ length: n }, (_, i) => (
        <div key={i} className={cn(CARD, 'p-5')}><Bone className="h-3 w-24" /><Bone className="mt-3 h-8 w-16" /><Bone className="mt-2 h-3 w-20" /></div>
      ))}
    </div>
  );
}

function Tabs({ n }: { n: number }) {
  return <div className="flex gap-2 overflow-hidden">{Array.from({ length: n }, (_, i) => <Bone key={i} className={cn('h-9 shrink-0 rounded-full', i % 2 ? 'w-24' : 'w-20')} />)}</div>;
}

function Toolbar({ chips }: { chips: number }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <Bone className="h-10 w-full rounded-full sm:w-80" />
      {chips > 0 && <div className="flex gap-1.5">{Array.from({ length: chips }, (_, i) => <Bone key={i} className="h-8 w-20 rounded-full" />)}</div>}
    </div>
  );
}

/** A table in a card: a header row and `rows` rows of `cols` cells; the first cell has a thumbnail or avatar. */
function Table({ rows, cols, thumb }: { rows: number; cols: number; thumb?: 'image' | 'avatar' }) {
  return (
    <div className={cn(CARD, 'overflow-hidden p-0')}>
      <div className="flex items-center gap-6 border-b border-line px-5 py-3.5">
        <Bone className="h-3 w-24 flex-[2]" />
        {Array.from({ length: cols - 1 }, (_, i) => <Bone key={i} className="hidden h-3 flex-1 md:block" />)}
      </div>
      {Array.from({ length: rows }, (_, r) => (
        <div key={r} className="flex items-center gap-6 border-b border-line/60 px-5 py-3.5 last:border-0">
          <div className="flex min-w-0 flex-[2] items-center gap-3">
            {thumb && <Bone className={cn('shrink-0', thumb === 'image' ? 'h-10 w-14 rounded-lg' : 'h-9 w-9 rounded-full')} />}
            <div className="min-w-0 flex-1"><Bone className={cn('h-3.5', W[r % W.length])} /><Bone className="mt-2 h-3 w-1/3" /></div>
          </div>
          {Array.from({ length: cols - 1 }, (_, i) => <div key={i} className="hidden flex-1 md:block"><Bone className={cn('h-3', i % 2 ? 'w-3/5' : 'w-4/5')} /></div>)}
        </div>
      ))}
    </div>
  );
}

/** Most Studio pages: title, maybe stats and tabs, a search bar, then a table. */
export function ListSkeleton({ breadcrumb, label = 'Đang tải', stats = 0, tabs = 0, chips = 0, action, rows = 8, cols = 5, thumb }: {
  breadcrumb: Crumb[]; label?: string; stats?: number; tabs?: number; chips?: number; action?: boolean; rows?: number; cols?: number; thumb?: 'image' | 'avatar';
}) {
  return (
    <Shell breadcrumb={breadcrumb} label={label}>
      <Title action={action} />
      {stats > 0 && <Stats n={stats} />}
      {tabs > 0 && <Tabs n={tabs} />}
      <Toolbar chips={chips} />
      <Table rows={rows} cols={cols} thumb={thumb} />
    </Shell>
  );
}

/** Studio → Tổng quan: greeting, four stats, featured articles and the side lists. */
export function OverviewSkeleton() {
  const list = (n: number, thumb?: boolean) => Array.from({ length: n }, (_, i) => (
    <div key={i} className="flex items-center gap-3 py-2.5">
      {thumb ? <Bone className="h-10 w-14 shrink-0 rounded-lg" /> : <Bone className="h-7 w-7 shrink-0 rounded-full" />}
      <div className="min-w-0 flex-1"><Bone className={cn('h-3.5', W[i % W.length])} /><Bone className="mt-2 h-3 w-1/3" /></div>
    </div>
  ));
  return (
    <Shell breadcrumb={crumbs('Tổng quan')} label="Đang tải tổng quan" page={cn(PAGE, 'md:space-y-8')}>
      <div><Bone className="h-3.5 w-32" /><Bone className="mt-3 h-10 w-80 max-w-full" /><Bone className="mt-3 h-4 w-72" /></div>
      <Stats n={4} />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className={cn(CARD, 'p-5')}><Bone className="mb-3 h-4 w-36" />{list(5, true)}</div>
        <div className="space-y-6">
          <div className={cn(CARD, 'p-5')}><Bone className="mb-3 h-4 w-20" />{list(3)}</div>
          <div className={cn(CARD, 'p-5')}><Bone className="mb-3 h-4 w-32" />{list(4)}</div>
        </div>
      </div>
    </Shell>
  );
}

/** Studio → Phân tích: title, stats, a chart and two lists. */
export function AnalyticsSkeleton() {
  return (
    <Shell breadcrumb={crumbs('Phân tích')} label="Đang tải số liệu" page={cn(PAGE, 'space-y-8')}>
      <Title wide />
      <div><Bone className="h-5 w-32" /><Bone className="mt-2 h-3 w-96 max-w-full" /></div>
      <div className="grid gap-4 md:grid-cols-3">
        {Array.from({ length: 3 }, (_, i) => <div key={i} className={cn(CARD, 'p-6')}><Bone className="h-3 w-28" /><Bone className="mt-4 h-8 w-16" /></div>)}
      </div>
      <div className={cn(CARD, 'p-6')}>
        <Bone className="h-4 w-24" />
        <div className="mt-6 flex h-56 items-end gap-2">
          {[30, 45, 25, 60, 40, 75, 50, 85, 35, 65, 55, 90, 45, 70].map((h, i) => (
            <div key={i} className="flex-1" style={{ height: `${h}%` }}><Bone className="h-full w-full rounded-b-none rounded-t-md" /></div>
          ))}
        </div>
      </div>
    </Shell>
  );
}

/** A form page (thuật ngữ, sách): title, then labelled fields in a column. */
export function FormSkeleton({ breadcrumb, label = 'Đang mở biểu mẫu' }: { breadcrumb: Crumb[]; label?: string }) {
  return (
    <Shell breadcrumb={breadcrumb} label={label} page="mx-auto w-full max-w-5xl flex-1 p-4 md:p-6 lg:p-10 space-y-8">
      <div className="flex items-start justify-between gap-4 border-b border-line pb-6">
        <div><Bone className="h-7 w-56" /><Bone className="mt-2.5 h-4 w-80 max-w-full" /></div>
        <Bone className="h-7 w-20 rounded-full" />
      </div>
      {['max-w-md h-11', 'max-w-xs h-11', 'max-w-lg h-24', 'max-w-xl h-14'].map((f, i) => (
        <div key={i}><Bone className="mb-2.5 h-3.5 w-32" /><Bone className={cn('w-full rounded-xl', f)} /></div>
      ))}
      <div className="flex justify-between border-t border-line pt-6"><Bone className="h-10 w-24 rounded-full" /><Bone className="h-10 w-52 rounded-full" /></div>
    </Shell>
  );
}

/** The article / chapter editor: a toolbar on top, the page in the middle, settings on the side. */
export function EditorSkeleton({ breadcrumb, label = 'Đang mở trình soạn thảo', header = true }: { breadcrumb?: Crumb[]; label?: string; header?: boolean }) {
  return (
    <Shell breadcrumb={breadcrumb} label={label} header={header} page="flex-1 w-full p-4 md:p-6 lg:p-8">
      <div className="mx-auto flex max-w-[1400px] items-center gap-2 pb-5">
        {Array.from({ length: 9 }, (_, i) => <Bone key={i} className="h-8 w-8 rounded-lg" />)}
        <Bone className="ml-auto h-9 w-28 rounded-full" />
      </div>
      <div className="mx-auto grid max-w-[1400px] gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className={cn(CARD, 'min-h-[60vh] p-8 md:p-12')}>
          <Bone className="h-9 w-3/4" />
          <Bone className="mt-3 h-4 w-1/3" />
          {Array.from({ length: 10 }, (_, i) => <Bone key={i} className={cn('mt-4 h-3.5', i % 4 === 3 ? 'w-1/2' : 'w-full')} />)}
        </div>
        <aside className={cn(CARD, 'space-y-5 p-5')}>
          <Bone className="aspect-video w-full rounded-xl" />
          {Array.from({ length: 4 }, (_, i) => <div key={i}><Bone className="mb-2 h-3 w-24" /><Bone className="h-10 w-full rounded-xl" /></div>)}
        </aside>
      </div>
    </Shell>
  );
}

/** The dot-grid canvas of the Brain atlas, with a pulsing core. */
function AtlasCanvas({ className }: { className?: string }) {
  return (
    <div className={cn('relative grid place-items-center overflow-hidden rounded-[1.25rem] bg-[#f4f4f5] ring-1 ring-black/5 dark:bg-[#1e1e1e] dark:ring-white/10', className)}>
      <span className="relative grid h-24 w-24 place-items-center">
        <span className="absolute inset-0 animate-ping rounded-full bg-violet-500/10 [animation-duration:2s]" />
        <span className="h-10 w-10 animate-pulse rounded-full bg-violet-500/25" />
      </span>
    </div>
  );
}

/** Studio → Brain → Bản đồ: title, then the atlas and its side column. */
export function AtlasSkeleton({ breadcrumb }: { breadcrumb: Crumb[] }) {
  return (
    <Shell breadcrumb={breadcrumb} label="Đang vẽ bản đồ Brain">
      <Title action />
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        <AtlasCanvas className="h-[max(520px,calc(100dvh-270px))]" />
        <aside className={cn(CARD, 'space-y-3 p-4')}>
          <Bone className="h-3 w-28" />
          {Array.from({ length: 9 }, (_, i) => (
            <div key={i} className="flex items-center gap-2.5"><Bone className="h-6 w-6 shrink-0 rounded-full" /><Bone className={cn('h-3.5', W[i % W.length])} /></div>
          ))}
        </aside>
      </div>
    </Shell>
  );
}

/** Studio → Brain → a user or a project: who it is, a notice, stats, tabs and a list. */
export function BrainOwnerSkeleton({ breadcrumb, label }: { breadcrumb: Crumb[]; label: string }) {
  return (
    <Shell breadcrumb={breadcrumb} label={label}>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3"><Bone className="h-11 w-11 rounded-full" /><div><Bone className="h-6 w-40" /><Bone className="mt-2 h-3.5 w-56" /></div></div>
        <div className="flex gap-2"><Bone className="h-9 w-36 rounded-full" /><Bone className="h-9 w-24 rounded-full" /></div>
      </div>
      <Bone className="h-11 w-full rounded-xl" />
      <Stats n={5} />
      <div className="flex items-center justify-between gap-3"><Tabs n={3} /><Bone className="h-9 w-56 rounded-full" /></div>
      <div className={cn(CARD, 'overflow-hidden p-0')}>
        {Array.from({ length: 8 }, (_, i) => (
          <div key={i} className="flex items-center gap-4 border-b border-line/60 px-5 py-3.5 last:border-0">
            <div className="min-w-0 flex-1"><Bone className={cn('h-3.5', W[i % W.length])} /><Bone className="mt-2 h-3 w-1/2" /></div>
            <Bone className="h-3 w-20" /><Bone className="h-7 w-7 rounded-full" />
          </div>
        ))}
      </div>
    </Shell>
  );
}
