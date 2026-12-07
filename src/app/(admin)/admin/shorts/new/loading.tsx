import { FormSkeleton, crumbs } from '@/features/admin/components/AdminSkeleton';

export default function Loading() {
  return <FormSkeleton breadcrumb={crumbs({ label: 'Shorts', href: '/admin/shorts' }, 'Thêm Short')} />;
}
