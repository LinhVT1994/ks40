import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import BackButton from '@/components/shared/BackButton';
import ShortForm from '@/features/shorts/components/ShortForm';
import { getShortForEditAction } from '@/features/shorts/actions';
import { getEnabledTopicTreeAction } from '@/features/admin/actions/topic';
import { requireWriterPage } from '../guard';

export const metadata: Metadata = { title: 'Sửa Short', robots: { index: false, follow: false } };

export default async function EditMyShortPage({ params }: { params: Promise<{ id: string }> }) {
  await requireWriterPage();
  const { id } = await params;
  const [short, topics] = await Promise.all([getShortForEditAction(id), getEnabledTopicTreeAction()]);
  if (!short) notFound();
  return (
    <div className="mx-auto w-full max-w-5xl space-y-6 px-4 py-8 md:py-10">
      <BackButton />
      <h1 className="font-display text-2xl font-bold text-zinc-900 dark:text-white">Sửa Short</h1>
      <ShortForm topics={topics} initial={short} mode="writer" />
    </div>
  );
}
