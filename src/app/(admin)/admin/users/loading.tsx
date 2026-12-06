import { ListSkeleton, crumbs } from '@/features/admin/components/AdminSkeleton';

export default function Loading() {
  return <ListSkeleton breadcrumb={crumbs('Người dùng')} label="Đang tải người dùng" stats={4} chips={3} rows={6} cols={7} thumb="avatar" />;
}
