import AdminHeader from '@/features/admin/components/AdminHeader';
import { listPromptTasksAction } from '@/features/tools/prompts/actions/tasks';
import PromptTaskManager from '@/features/tools/prompts/components/PromptTaskManager';

export default async function AdminPromptTasksPage() {
  const tasks = await listPromptTasksAction();
  return (
    <>
      <AdminHeader breadcrumb={[{ label: 'Studio', href: '/admin/overview' }, { label: 'Prompt', href: '/admin/prompts' }, { label: 'Loại công việc' }]} />
      <div className="mx-auto w-full max-w-3xl flex-1 space-y-6 p-4 md:p-8">
        <div>
          <h1 className="font-display text-2xl font-bold text-zinc-800 dark:text-white">Loại công việc</h1>
          <p className="mt-1 text-sm text-zinc-500">
            Bộ lọc thứ hai của Thư viện Prompt, cạnh lĩnh vực. Thứ tự ở đây là thứ tự hiện trên trang. Xoá một loại thì các prompt của nó vẫn còn, chỉ không còn loại công việc.
          </p>
        </div>
        <PromptTaskManager tasks={tasks} />
      </div>
    </>
  );
}
