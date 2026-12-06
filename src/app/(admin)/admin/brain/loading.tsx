import { ListSkeleton, crumbs } from '@/features/admin/components/AdminSkeleton';

export default function Loading() {
  return <ListSkeleton breadcrumb={crumbs('Brain')} label="Đang tải Brain" stats={5} rows={6} cols={7} thumb="avatar" />;
}
