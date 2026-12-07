import { notFound } from 'next/navigation';
import AdminHeader from '@/features/admin/components/AdminHeader';
import { getPromptForEditAction, getPromptTaskOptionsAction, getPromptTopicOptionsAction } from '@/features/tools/prompts/actions/manage';
import PromptForm from '@/features/tools/prompts/components/PromptForm';

export default async function AdminEditPromptPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [prompt, topics, tasks] = await Promise.all([getPromptForEditAction(id), getPromptTopicOptionsAction(), getPromptTaskOptionsAction()]);
  if (!prompt) notFound();
  return (
    <>
      <AdminHeader breadcrumb={[{ label: 'Studio', href: '/admin/overview' }, { label: 'Prompt', href: '/admin/prompts' }, { label: 'Duyệt / sửa' }]} />
      <div className="mx-auto w-full max-w-6xl flex-1 p-4 md:p-8">
        <h1 className="font-display text-2xl font-bold text-zinc-800 dark:text-white">{prompt.title}</h1>
        <p className="mb-8 mt-1 text-sm text-zinc-500">Đóng góp bởi {prompt.author?.name ?? 'Lenote'}</p>
        <PromptForm initial={prompt} topics={topics} tasks={tasks} admin doneHref="/admin/prompts" />
      </div>
    </>
  );
}
