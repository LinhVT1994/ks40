import type { Metadata } from 'next';
import BackButton from '@/components/shared/BackButton';
import ShortForm from '@/features/shorts/components/ShortForm';
import { getEnabledTopicTreeAction } from '@/features/admin/actions/topic';
import { requireWriterPage } from '../guard';

export const metadata: Metadata = { title: 'Thêm Short', robots: { index: false, follow: false } };

export default async function NewMyShortPage() {
  await requireWriterPage();
  const topics = await getEnabledTopicTreeAction();
  return (
    <div className="mx-auto w-full max-w-5xl space-y-6 px-4 py-8 md:py-10">
      <BackButton />
      <h1 className="font-display text-2xl font-bold text-zinc-900 dark:text-white">Thêm Short</h1>
      <ShortForm topics={topics} mode="writer" />
    </div>
  );
}
