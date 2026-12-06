import { BrainOwnerSkeleton, crumbs } from '@/features/admin/components/AdminSkeleton';

export default function Loading() {
  return <BrainOwnerSkeleton breadcrumb={crumbs({ label: 'Brain', href: '/admin/brain' }, '…')} label="Đang tải dự án" />;
}
