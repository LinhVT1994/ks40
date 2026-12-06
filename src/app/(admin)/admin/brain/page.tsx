import Link from 'next/link';
import { Network, Search } from 'lucide-react';
import AdminHeader from '@/features/admin/components/AdminHeader';
import Avatar from '@/components/shared/Avatar';
import { requireAdmin } from '@/lib/authorization';
import { brainUsers } from '@/features/admin/server/brain';
import { BRAIN_LIMITS } from '@/features/brain/lib/input';
import { fmtAgo, fmtBytes, fmtCount } from '@/features/brain/components/format';
import { CARD, EMPTY, OpenInBrain, PAGE, hrefWith, Stat } from '@/features/admin/components/brain/BrainAdminBits';
import { cn } from '@/lib/utils';

export const metadata = { title: 'Brain' };

type Search = { q?: string; page?: string };

const COLS = 'grid-cols-[minmax(0,3fr)_repeat(4,minmax(0,1fr))_minmax(0,1.3fr)_minmax(0,1.1fr)]';

/** How full a quota is, as a thin bar under the number. */
function Meter({ used, max }: { used: number; max: number }) {
  const pct = Math.min(100, Math.round((used / max) * 100));
  return (
    <span className="mt-1 block h-1 w-full max-w-[72px] overflow-hidden rounded-full bg-ink/[0.06]" title={`${pct}% hạn mức`}>
      <span className={cn('block h-full rounded-full', pct >= 90 ? 'bg-rose-500' : pct >= 70 ? 'bg-amber-500' : 'bg-primary')} style={{ width: `${pct}%` }} />
    </span>
  );
}

export default async function AdminBrainPage({ searchParams }: { searchParams: Promise<Search> }) {
  await requireAdmin();
  const sp = await searchParams;
  const page = Math.max(1, Number(sp.page) || 1);
  const { users, total, pages, totals } = await brainUsers({ q: sp.q, page });

  return (
    <>
      <AdminHeader breadcrumb={[{ label: 'Studio', href: '/admin/overview' }, { label: 'Brain' }]} />
      <div className={PAGE}>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-zinc-800 dark:text-white font-display">Lenote Brain</h1>
            <p className="text-sm text-zinc-500 mt-1">Dữ liệu Brain của mọi người dùng: dự án, phiên, bản ghi, file và memory.</p>
          </div>
          <div className="flex items-center gap-2">
          <OpenInBrain />
          <Link href="/admin/brain/map" className="inline-flex h-10 items-center gap-1.5 rounded-full bg-primary px-4 text-sm font-medium text-white"><Network className="h-4 w-4" aria-hidden="true" /> Bản đồ toàn hệ thống</Link>
          <form className="relative" action="/admin/brain">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden="true" />
            <input name="q" defaultValue={sp.q} placeholder="Tìm theo tên hoặc email" aria-label="Tìm người dùng"
              className="h-10 w-72 rounded-full border border-card-line bg-panel pl-9 pr-4 text-sm text-ink outline-none focus:border-primary" />
          </form>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
          <Stat label="Người dùng Brain" value={fmtCount(totals.users)} />
          <Stat label="Dự án" value={fmtCount(totals.projects)} />
          <Stat label="Memory" value={fmtCount(totals.memories)} />
          <Stat label="Bản ghi" value={fmtCount(totals.records)} />
          <Stat label="Dung lượng" value={fmtBytes(totals.bytes)} sub="bản ghi + file" />
        </div>

        <div className="overflow-x-auto">
          <div className={cn(CARD, 'min-w-[860px]')}>
            <div className={`grid ${COLS} gap-x-4 border-b border-card-line px-5 py-3 text-xs font-medium text-muted`}>
              <div>Người dùng</div>
              <div className="text-right">Dự án</div>
              <div className="text-right">Memory</div>
              <div className="text-right">Bản ghi</div>
              <div className="text-right">Nhật ký</div>
              <div className="text-right">File</div>
              <div className="text-right">Hoạt động</div>
            </div>
            {users.length === 0 ? (
              <p className={EMPTY}>{sp.q ? 'Không ai khớp với tìm kiếm.' : 'Chưa ai dùng Lenote Brain.'}</p>
            ) : (
              <ul className="divide-y divide-card-line/70">
                {users.map(u => (
                  <li key={u.id}>
                    <Link href={`/admin/brain/${u.id}`} className={`grid ${COLS} items-center gap-x-4 px-5 py-3 transition-colors hover:bg-ink/[0.03]`}>
                      <span className="flex min-w-0 items-center gap-3">
                        <Avatar src={u.image} name={u.name} size={32} />
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-medium text-ink">{u.name ?? 'Chưa đặt tên'}</span>
                          <span className="block truncate text-xs text-muted">{u.email}</span>
                        </span>
                      </span>
                      <span className="flex flex-col items-end text-sm tabular-nums text-ink">{fmtCount(u.projects)}<Meter used={u.projects} max={BRAIN_LIMITS.projects} /></span>
                      <span className="flex flex-col items-end text-sm tabular-nums text-ink">{fmtCount(u.memories)}<Meter used={u.memories} max={BRAIN_LIMITS.memories} /></span>
                      <span className="flex flex-col items-end text-sm tabular-nums text-ink">{fmtCount(u.records)}<Meter used={u.recordBytes} max={BRAIN_LIMITS.recordBytesTotal} /></span>
                      <span className="flex flex-col items-end text-sm tabular-nums text-ink">{fmtCount(u.logs)}<Meter used={u.logs} max={BRAIN_LIMITS.logs} /></span>
                      <span className="flex flex-col items-end text-sm tabular-nums text-ink">
                        <span>{fmtCount(u.files)} <span className="text-xs text-muted">· {fmtBytes(u.fileBytes)}</span></span>
                        <Meter used={u.fileBytes} max={BRAIN_LIMITS.fileBytesTotal} />
                      </span>
                      <span className="text-right text-xs text-muted">{u.lastActiveAt ? fmtAgo(u.lastActiveAt) : '—'}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        {pages > 1 && (
          <div className="flex items-center justify-between text-sm text-muted">
            <span>Trang {page}/{pages} · {fmtCount(total)} người dùng</span>
            <span className="flex gap-3">
              {page > 1 && <Link className="font-medium text-primary hover:underline" href={hrefWith('/admin/brain', sp, { page: String(page - 1) })}>← Trước</Link>}
              {page < pages && <Link className="font-medium text-primary hover:underline" href={hrefWith('/admin/brain', sp, { page: String(page + 1) })}>Sau →</Link>}
            </span>
          </div>
        )}
      </div>
    </>
  );
}
