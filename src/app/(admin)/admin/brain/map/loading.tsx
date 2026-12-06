import { AtlasSkeleton, crumbs } from '@/features/admin/components/AdminSkeleton';

export default function Loading() {
  return <AtlasSkeleton breadcrumb={crumbs({ label: 'Brain', href: '/admin/brain' }, 'Bản đồ')} />;
}
