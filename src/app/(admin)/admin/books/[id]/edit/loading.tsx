import { FormSkeleton, crumbs } from '@/features/admin/components/AdminSkeleton';

export default function Loading() {
  return <FormSkeleton breadcrumb={crumbs({ label: 'Nội dung', href: '/admin/documents' }, 'Sửa Lộ trình')} label="Đang mở sách" />;
}
