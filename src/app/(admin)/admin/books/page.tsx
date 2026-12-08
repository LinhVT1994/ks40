import Link from 'next/link';
import { Plus } from 'lucide-react';
import AdminHeader from '@/features/admin/components/AdminHeader';
import BookClient from '@/features/admin/components/BookClient';
import { getAllBooksAction } from '@/features/admin/actions/book';

export default async function AdminBooksPage() {
  const books = await getAllBooksAction();
  const published = books.filter(b => b.published).length;
  return (
    <>
      <AdminHeader breadcrumb={[{ label: 'Studio', href: '/admin/overview' }, { label: 'Sách' }]} />
      <div className="mx-auto w-full max-w-[1400px] flex-1 space-y-7 p-4 md:p-6 lg:p-8">
        <div className="flex items-end justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-bold text-zinc-900 dark:text-white">Sách</h1>
            <p className="mt-1 text-sm text-zinc-500">
              {books.length} cuốn · {published} đã đăng · {books.length - published} nháp
            </p>
          </div>
          <Link href="/admin/books/create"
            className="inline-flex items-center gap-2 rounded-xl bg-brand px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-brand/90">
            <Plus className="h-4 w-4" /> Sách mới
          </Link>
        </div>
        <BookClient books={books} />
      </div>
    </>
  );
}
