import Link from 'next/link';
import { ListOrdered, Plus } from 'lucide-react';
import AdminHeader from '@/features/admin/components/AdminHeader';
import { getAdminPromptsAction } from '@/features/tools/prompts/actions/manage';
import PromptRowList from '@/features/tools/prompts/components/PromptRowList';

export default async function AdminPromptsPage() {
  const prompts = await getAdminPromptsAction();
  const published = prompts.filter(p => p.status === 'PUBLISHED').length;
  const pending = prompts.filter(p => p.status === 'PENDING').length;
  return (
    <>
      <AdminHeader breadcrumb={[{ label: 'Studio', href: '/admin/overview' }, { label: 'Prompt' }]} />
      <div className="mx-auto w-full max-w-[1400px] flex-1 space-y-6 p-4 md:p-6 lg:p-8">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h1 className="font-display text-2xl font-bold text-zinc-800 dark:text-white">Thư viện Prompt</h1>
            <p className="mt-1 text-sm text-zinc-500">
              {prompts.length} prompt · {published} đã đăng
              {pending > 0 && <> · <span className="font-semibold text-amber-600 dark:text-amber-400">{pending} chờ duyệt</span></>}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
          <Link href="/admin/prompts/tasks"
            className="ui-btn w-fit">
            <ListOrdered className="h-4 w-4" /> Loại công việc
          </Link>
          <Link href="/admin/prompts/new"
            className="ui-btn ui-btn-primary w-fit">
            <Plus className="h-4 w-4" /> Thêm prompt
          </Link>
          </div>
        </div>
        <PromptRowList prompts={prompts} editHref={id => `/admin/prompts/${id}/edit`} showAuthor
          emptyHint="Bấm “Thêm prompt”, hoặc đợi thành viên đóng góp." />
      </div>
    </>
  );
}
