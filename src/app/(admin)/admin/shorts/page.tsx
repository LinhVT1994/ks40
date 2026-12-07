import Link from 'next/link';
import { Plus } from 'lucide-react';
import AdminHeader from '@/features/admin/components/AdminHeader';
import ShortsAdminList from '@/features/shorts/components/ShortsAdminList';
import { getAdminShortsAction } from '@/features/shorts/actions';

export default async function AdminShortsPage() {
  const shorts = await getAdminShortsAction();
  const published = shorts.filter(s => s.status === 'PUBLISHED').length;
  const pending = shorts.filter(s => s.status === 'PENDING').length;
  return (
    <>
      <AdminHeader breadcrumb={[{ label: 'Studio', href: '/admin/overview' }, { label: 'Shorts' }]} />
      <div className="mx-auto w-full max-w-[1400px] flex-1 space-y-6 p-4 md:p-6 lg:p-8">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h1 className="font-display text-2xl font-bold text-zinc-800 dark:text-white">Shorts</h1>
            <p className="mt-1 text-sm text-zinc-500">
              {shorts.length} Short · {published} đã đăng
              {pending > 0 && <> · <span className="font-semibold text-amber-600 dark:text-amber-400">{pending} chờ duyệt</span></>}
            </p>
          </div>
          <Link href="/admin/shorts/new"
            className="flex w-fit items-center gap-2 whitespace-nowrap rounded-xl bg-brand px-5 py-2.5 text-sm font-bold text-white shadow-lg shadow-primary/20 transition-all hover:bg-brand/90 active:scale-95">
            <Plus className="h-4 w-4" /> Thêm Short
          </Link>
        </div>
        <ShortsAdminList shorts={shorts} showAuthor />
      </div>
    </>
  );
}
