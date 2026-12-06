import { ListSkeleton, crumbs } from '@/features/admin/components/AdminSkeleton';

export default function Loading() {
  return <ListSkeleton breadcrumb={crumbs('Thông báo')} label="Đang tải thông báo" tabs={3} chips={6} rows={8} cols={4} thumb="avatar" />;
}
