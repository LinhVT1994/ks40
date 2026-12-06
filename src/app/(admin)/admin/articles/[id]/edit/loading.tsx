import { FormSkeleton, crumbs } from '@/features/admin/components/AdminSkeleton';

export default function Loading() {
  return <FormSkeleton breadcrumb={crumbs({ label: 'Bài viết', href: '/admin/documents' }, 'Chỉnh sửa')} label="Đang mở bài viết" />;
}
