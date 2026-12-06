import { FormSkeleton, crumbs } from '@/features/admin/components/AdminSkeleton';

export default function Loading() {
  return <FormSkeleton breadcrumb={crumbs({ label: 'Thuật ngữ', href: '/admin/glossary' }, 'Chỉnh sửa')} />;
}
