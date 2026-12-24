import { redirect } from 'next/navigation';
import AdminHeader from '@/features/admin/components/AdminHeader';
import { getAdminNotificationsAction, getNotificationStatsAction } from '@/features/admin/actions/notifications';
import { getSiteConfigAction } from '@/features/admin/actions/config';
import type { SiteAnnouncement } from '@/features/admin/actions/config';
import { db } from '@/lib/db';
import NotificationsAdminClient from './NotificationsAdminClient';

export default async function AdminNotificationsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; type?: string; read?: string; q?: string; page?: string }>;
}) {
  const params = await searchParams;
  // The histories are on the pages of what they are about now.
  if (params.tab === 'history') redirect('/admin/notifications?tab=email');
  if (params.tab === 'sent') redirect('/admin/notifications?tab=send');
  const page = Math.max(1, parseInt(params.page ?? '1') || 1);

  const [{ notifications, total, pages }, stats, users, announcementRaw] = await Promise.all([
    getAdminNotificationsAction({
      page,
      type: params.type,
      read: params.read,
      q: params.q,
    }),
    getNotificationStatsAction(),
    db.user.findMany({ select: { id: true, name: true, email: true }, orderBy: { name: 'asc' } }),
    getSiteConfigAction('site_announcement'),
  ]);
  const announcement = (announcementRaw as SiteAnnouncement | null) ?? null;

  return (
    <>
      <AdminHeader
        breadcrumb={[{ label: 'Studio', href: '/admin/overview' }, { label: 'Thông báo' }]}
      />
      <div className="mx-auto w-full max-w-[1400px] flex-1 p-4 md:p-6 lg:p-8 space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-zinc-800 dark:text-white font-display">Quản lý thông báo</h1>
          <p className="text-sm text-zinc-500 mt-1">Gửi và quản lý thông báo đến người dùng</p>
        </div>

        <NotificationsAdminClient
          notifications={notifications as any}
          stats={stats}
          users={users}
          announcement={announcement}
          total={total}
          pages={pages}
          currentPage={page}
          currentType={params.type ?? 'all'}
          currentRead={params.read ?? 'all'}
          currentQ={params.q ?? ''}
        />
      </div>
    </>
  );
}
