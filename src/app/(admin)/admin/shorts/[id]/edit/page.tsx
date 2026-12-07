import { notFound } from 'next/navigation';
import AdminHeader from '@/features/admin/components/AdminHeader';
import ShortForm from '@/features/shorts/components/ShortForm';
import { getShortForEditAction } from '@/features/shorts/actions';
import { getTopicTreeAction } from '@/features/admin/actions/topic';

export default async function EditShortPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [short, topics] = await Promise.all([getShortForEditAction(id), getTopicTreeAction()]);
  if (!short) notFound();
  return (
    <>
      <AdminHeader breadcrumb={[{ label: 'Studio', href: '/admin/overview' }, { label: 'Shorts', href: '/admin/shorts' }, { label: short.title }]} />
      <div className="mx-auto w-full max-w-5xl flex-1 space-y-6 p-4 md:p-6 lg:p-8">
        <h1 className="font-display text-2xl font-bold text-zinc-800 dark:text-white">Sửa Short</h1>
        <ShortForm topics={topics} initial={short} />
      </div>
    </>
  );
}
