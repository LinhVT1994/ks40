import { ListSkeleton, crumbs } from '@/features/admin/components/AdminSkeleton';

export default function Loading() {
  return <ListSkeleton breadcrumb={crumbs('Shorts')} label="Đang tải Shorts" action rows={6} cols={4} thumb="image" />;
}
