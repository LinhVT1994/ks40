import AdminHeader from '@/features/admin/components/AdminHeader';
import { getTeamTopicOptionsAction } from '@/features/tools/teams/actions/manage';
import TeamForm from '@/features/tools/teams/components/TeamForm';

export default async function AdminNewTeamPage() {
  const topics = await getTeamTopicOptionsAction();
  return (
    <>
      <AdminHeader breadcrumb={[{ label: 'Studio', href: '/admin/overview' }, { label: 'Đội AI', href: '/admin/teams' }, { label: 'Tạo đội' }]} />
      <div className="mx-auto w-full max-w-6xl flex-1 p-4 md:p-8">
        <h1 className="mb-8 font-display text-2xl font-bold text-zinc-800 dark:text-white">Tạo đội AI</h1>
        <TeamForm topics={topics} admin doneHref="/admin/teams" />
      </div>
    </>
  );
}
