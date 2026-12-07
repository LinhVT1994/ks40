import AdminHeader from '@/features/admin/components/AdminHeader';
import ShortForm from '@/features/shorts/components/ShortForm';
import { getTopicTreeAction } from '@/features/admin/actions/topic';

export default async function NewShortPage() {
  const topics = await getTopicTreeAction();
  return (
    <>
      <AdminHeader breadcrumb={[{ label: 'Studio', href: '/admin/overview' }, { label: 'Shorts', href: '/admin/shorts' }, { label: 'Thêm Short' }]} />
      <div className="mx-auto w-full max-w-5xl flex-1 space-y-6 p-4 md:p-6 lg:p-8">
        <h1 className="font-display text-2xl font-bold text-zinc-800 dark:text-white">Thêm Short</h1>
        <ShortForm topics={topics} />
      </div>
    </>
  );
}
