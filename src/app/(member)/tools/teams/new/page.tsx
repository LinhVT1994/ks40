import Link from 'next/link';
import type { Metadata } from 'next';
import { requireMemberPage } from '@/features/tools/prompts/server/guard';
import { getTeamTopicOptionsAction } from '@/features/tools/teams/actions/manage';
import TeamForm from '@/features/tools/teams/components/TeamForm';

export const metadata: Metadata = { title: 'Tạo đội AI', robots: { index: false, follow: false } };

export default async function NewTeamPage() {
  await requireMemberPage('/tools/teams/new');
  const topics = await getTeamTopicOptionsAction();
  return (
    <div className="mx-auto w-full max-w-[1120px] px-4 pb-16 md:px-8 animate-in fade-in duration-500">
      <nav className="pt-8 text-sm text-muted" aria-label="Breadcrumb">
        <Link href="/tools/teams" className="hover:text-primary">Đội AI</Link> <span className="mx-1">›</span> <span className="text-ink">Tạo đội</span>
      </nav>
      <header className="mt-6 mb-10 max-w-2xl">
        <h1 className="text-3xl font-display font-medium tracking-tight text-ink md:text-4xl">Tạo đội AI<span className="text-primary">.</span></h1>
        <p className="mt-3 text-[15px] leading-relaxed text-muted">
          Chia một việc lớn thành vài bước, mỗi bước một bot. Admin duyệt rồi đăng lên Lenote, kèm tên bạn.
          Bạn có thể lưu nháp và quay lại sửa trong <Link href="/tools/teams/mine" className="text-primary hover:underline">Đội của tôi</Link>.
        </p>
      </header>
      <TeamForm topics={topics} doneHref="/tools/teams/mine" />
    </div>
  );
}
