import type { Metadata } from 'next';
import Link from 'next/link';
import { Plus } from 'lucide-react';
import ShortsAdminList from '@/features/shorts/components/ShortsAdminList';
import { getMyShortsAction } from '@/features/shorts/actions';
import { requireWriterPage } from './guard';

export const metadata: Metadata = { title: 'Short của tôi', robots: { index: false, follow: false } };

export default async function MyShortsPage() {
  await requireWriterPage();
  const shorts = await getMyShortsAction();
  const waiting = shorts.filter(s => s.status === 'PENDING').length;
  return (
    <div className="mx-auto w-full max-w-5xl space-y-6 px-4 py-8 md:py-10">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="font-display text-2xl font-bold text-zinc-900 dark:text-white">Short của tôi</h1>
          <p className="mt-1 text-sm text-zinc-500">
            Video ngắn tóm tắt bài viết của bạn. Short được admin duyệt rồi mới hiện trên trang Shorts.
            {waiting > 0 && <> <span className="font-semibold text-amber-600 dark:text-amber-400">{waiting} đang chờ duyệt.</span></>}
          </p>
        </div>
        <Link href="/write/shorts/new"
          className="flex w-fit items-center gap-2 whitespace-nowrap rounded-xl bg-brand px-5 py-2.5 text-sm font-bold text-white shadow-lg shadow-primary/20 transition-all hover:bg-brand/90 active:scale-95">
          <Plus className="h-4 w-4" /> Thêm Short
        </Link>
      </div>
      <ShortsAdminList shorts={shorts} editBase="/write/shorts"
        emptyHint="Quay một video ngắn tóm tắt bài của bạn, rồi bấm “Thêm Short” để tải lên hoặc dán link YouTube." />
    </div>
  );
}
