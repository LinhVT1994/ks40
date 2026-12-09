import Link from 'next/link';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { requireMemberPage } from '@/features/tools/prompts/server/guard';
import { getTeamForEditAction, getTeamTopicOptionsAction } from '@/features/tools/teams/actions/manage';
import TeamForm from '@/features/tools/teams/components/TeamForm';

export const metadata: Metadata = { title: 'Sửa đội AI', robots: { index: false, follow: false } };

export default async function EditMyTeamPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requireMemberPage(`/tools/teams/mine/${id}`);
  const [team, topics] = await Promise.all([getTeamForEditAction(id), getTeamTopicOptionsAction()]);
  if (!team) notFound();
  return (
    <div className="mx-auto w-full max-w-[1120px] px-4 pb-16 md:px-8">
      <nav className="pt-8 text-sm text-muted" aria-label="Breadcrumb">
        <Link href="/tools/teams/mine" className="hover:text-primary">Đội của tôi</Link> <span className="mx-1">›</span> <span className="text-ink">Sửa</span>
      </nav>
      <h1 className="mt-6 mb-10 text-3xl font-display font-medium tracking-tight text-ink">Sửa đội</h1>
      <TeamForm initial={team} topics={topics} doneHref="/tools/teams/mine" />
    </div>
  );
}
