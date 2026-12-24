import Link from 'next/link';
import { Plus } from 'lucide-react';
import AdminHeader from '@/features/admin/components/AdminHeader';
import { getAdminTeamsAction } from '@/features/tools/teams/actions/manage';
import { TeamRowList } from '@/features/tools/teams/components/TeamRows';

export default async function AdminTeamsPage() {
  const teams = await getAdminTeamsAction();
  const published = teams.filter(t => t.status === 'PUBLISHED').length;
  const pending = teams.filter(t => t.status === 'PENDING').length;
  return (
    <>
      <AdminHeader breadcrumb={[{ label: 'Studio', href: '/admin/overview' }, { label: 'Đội AI' }]} />
      <div className="mx-auto w-full max-w-[1400px] flex-1 space-y-6 p-4 md:p-6 lg:p-8">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h1 className="font-display text-2xl font-bold text-zinc-800 dark:text-white">Đội AI</h1>
            <p className="mt-1 text-sm text-zinc-500">
              {teams.length} đội · {published} đã đăng
              {pending > 0 && <> · <span className="font-semibold text-amber-600 dark:text-amber-400">{pending} chờ duyệt</span></>}
            </p>
          </div>
          <Link href="/admin/teams/new"
            className="ui-btn ui-btn-primary w-fit">
            <Plus className="h-4 w-4" /> Tạo đội
          </Link>
        </div>
        <TeamRowList teams={teams} />
      </div>
    </>
  );
}
