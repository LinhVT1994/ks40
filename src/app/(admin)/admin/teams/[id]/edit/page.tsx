import { notFound } from 'next/navigation';
import AdminHeader from '@/features/admin/components/AdminHeader';
import { getTeamForEditAction, getTeamTopicOptionsAction } from '@/features/tools/teams/actions/manage';
import TeamForm from '@/features/tools/teams/components/TeamForm';

export default async function AdminEditTeamPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [team, topics] = await Promise.all([getTeamForEditAction(id), getTeamTopicOptionsAction()]);
  if (!team) notFound();
  return (
    <>
      <AdminHeader breadcrumb={[{ label: 'Studio', href: '/admin/overview' }, { label: 'Đội AI', href: '/admin/teams' }, { label: 'Duyệt / sửa' }]} />
      <div className="mx-auto w-full max-w-6xl flex-1 p-4 md:p-8">
        <h1 className="font-display text-2xl font-bold text-zinc-800 dark:text-white">{team.name}</h1>
        <p className="mb-8 mt-1 text-sm text-zinc-500">Tạo bởi {team.author?.name ?? 'Lenote'}</p>
        <TeamForm initial={team} topics={topics} admin doneHref="/admin/teams" />
      </div>
    </>
  );
}
