import AdminHeader from '@/features/admin/components/AdminHeader';
import BookCreateClient from '@/features/admin/components/BookCreateClient';

export default function BookCreatePage() {
  return (
    <>
      <AdminHeader
        breadcrumb={[
          { label: 'Studio', href: '/admin/overview' },
          { label: 'Sách', href: '/admin/books' },
          { label: 'Sách mới' },
        ]}
      />
      <div className="mx-auto w-full max-w-[1400px] flex-1 p-4 md:p-6 lg:p-8">
        <BookCreateClient />
      </div>
    </>
  );
}
