import Link from 'next/link';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ArrowUpRight, ShieldCheck } from 'lucide-react';
import { auth } from '@/auth';
import Avatar from '@/components/shared/Avatar';
import { SITE_URL } from '@/lib/seo';
import { cn } from '@/lib/utils';
import BrainAtlas from '@/features/admin/components/brain/BrainAtlas';
import { brainOwner, brainUsers, loadAtlas, logBrainAccess } from '@/features/admin/server/brain';
import { brainLinks, redirectToLogin } from '@/features/brain/server/base';
import { fmtAgo, fmtBytes } from '@/features/brain/components/format';

export const metadata: Metadata = { title: 'Quản trị' };

type Props = { searchParams: Promise<{ user?: string }> };

/*
 * brain.lenote.dev/admin: every user's Brain in one view, for admins only (others get a 404, as if the page
 * did not exist). The same live map as Studio → Brain → Bản đồ, with the totals and the most active users.
 * Nodes open the Studio pages on the main site, where the data can be edited. Each view is logged in the
 * Activity log, as in Studio.
 */
export default async function BrainAdminPage({ searchParams }: Props) {
  const [session, links, { user }] = await Promise.all([auth(), brainLinks(), searchParams]);
  if (!session?.user?.id) return redirectToLogin(links.href(user ? `/admin?user=${user}` : '/admin'));
  if (session.user.role !== 'ADMIN' || session.user.status === 'LOCKED') notFound();

  const owner = user ? await brainOwner(user) : null;
  if (user && !owner) notFound();
  const [{ atlas, ms }, list] = await Promise.all([loadAtlas(owner?.id), brainUsers({ limit: 12 })]);
  await logBrainAccess({
    admin: { id: session.user.id, name: session.user.name }, owner: owner ?? undefined, action: 'view',
    what: owner ? 'bản đồ (trang Brain)' : 'Brain toàn hệ thống (trang Brain)', link: `/brain/admin${owner ? `?user=${owner.id}` : ''}`,
  });

  const studio = links.onBrainHost ? SITE_URL : '';
  const here = (id?: string) => links.href(id ? `/admin?user=${id}` : '/admin');
  const ownerName = owner ? owner.name ?? owner.email ?? 'Người dùng' : null;
  const t = list.totals;
  const stats = [
    ['Người dùng', t.users.toLocaleString('vi-VN')], ['Dự án', t.projects.toLocaleString('vi-VN')],
    ['Memory', t.memories.toLocaleString('vi-VN')], ['Bản ghi', t.records.toLocaleString('vi-VN')], ['Dung lượng', fmtBytes(t.bytes)],
  ] as const;

  return (
    <div className="flex w-full flex-col gap-4 p-3 animate-in fade-in duration-500 lg:h-full lg:p-5">
      <header className="flex shrink-0 flex-wrap items-end justify-between gap-3 px-1">
        <div className="min-w-0">
          <p className="inline-flex items-center gap-1.5 rounded-full bg-violet-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-violet-700 dark:text-violet-300">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" /> Chỉ quản trị viên
          </p>
          <h1 className="mt-1.5 text-2xl font-semibold tracking-tight text-zinc-900 dark:text-white">
            {owner ? `Brain của ${ownerName}` : 'Toàn bộ Brain'}
          </h1>
          <p className="mt-0.5 text-sm text-zinc-500">
            Mọi người dùng, dự án, phiên chat và memory, cập nhật trực tiếp. Chỉ có tên và số đếm; mỗi lần xem được ghi vào Nhật ký hoạt động. Máy chủ chuẩn bị trong {ms} ms.
          </p>
        </div>
        <div className="flex flex-wrap gap-2 text-sm">
          {owner && <Link href={here()} className="ui-pill h-9 px-4">Toàn hệ thống</Link>}
          <a href={`${studio}${owner ? `/admin/brain/${owner.id}` : '/admin/brain'}`} className="ui-pill h-9 px-4">
            Quản lý trong Studio <ArrowUpRight className="h-4 w-4" />
          </a>
        </div>
      </header>

      <BrainAtlas atlas={atlas} scopeUser={owner?.id ?? null} studio={studio} scopeBase={`${here()}?user=`}
        height={{ root: 'min-h-0 flex-1 lg:grid-rows-[minmax(0,1fr)]', map: 'h-[520px] lg:h-full', side: 'lg:h-full' }} aside={owner ? undefined : (
        <>
          <div>
            <p className="text-xs font-medium text-muted">Toàn hệ thống</p>
            <dl className="mt-2 grid grid-cols-2 gap-2">
              {stats.map(([k, v], i) => (
                <div key={k} className={cn('rounded-xl bg-ink/[0.04] px-3 py-2', i === stats.length - 1 && 'col-span-2')}>
                  <dt className="text-[11px] text-muted">{k}</dt>
                  <dd className="whitespace-nowrap text-base font-semibold tabular-nums text-ink">{v}</dd>
                </div>
              ))}
            </dl>
          </div>
          <div>
            <p className="mb-1 text-xs font-medium text-muted">Người dùng · bấm để xem riêng</p>
            {list.users.length === 0 ? (
              <p className="text-xs text-muted">Chưa ai dùng Brain.</p>
            ) : (
              <ul className="max-h-60 overflow-y-auto">
                {list.users.map(u => (
                  <li key={u.id}>
                    <Link href={here(u.id)} className="flex items-center gap-2.5 rounded-lg px-2 py-1.5 transition hover:bg-ink/[0.05]">
                      <Avatar src={u.image} name={u.name} size={24} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] font-medium text-ink">{u.name || u.email || 'Người dùng'}</span>
                        <span className="block truncate text-[11px] tabular-nums text-muted">
                          {u.projects} dự án · {u.memories} memory{u.lastActiveAt ? ` · ${fmtAgo(u.lastActiveAt)}` : ''}
                        </span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )} />
    </div>
  );
}
