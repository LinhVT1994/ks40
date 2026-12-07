import AdminHeader from '@/features/admin/components/AdminHeader';
import { getPromptTaskOptionsAction, getPromptTopicOptionsAction } from '@/features/tools/prompts/actions/manage';
import PromptForm from '@/features/tools/prompts/components/PromptForm';

export default async function AdminNewPromptPage() {
  const [topics, tasks] = await Promise.all([getPromptTopicOptionsAction(), getPromptTaskOptionsAction()]);
  return (
    <>
      <AdminHeader breadcrumb={[{ label: 'Studio', href: '/admin/overview' }, { label: 'Prompt', href: '/admin/prompts' }, { label: 'Thêm' }]} />
      <div className="mx-auto w-full max-w-6xl flex-1 p-4 md:p-8">
        <h1 className="mb-8 font-display text-2xl font-bold text-zinc-800 dark:text-white">Thêm prompt</h1>
        <PromptForm topics={topics} tasks={tasks} admin doneHref="/admin/prompts" />
      </div>
    </>
  );
}
