import { ListSkeleton, crumbs } from '@/features/admin/components/AdminSkeleton';

export default function Loading() {
  return <ListSkeleton breadcrumb={crumbs('Hoạt động')} label="Đang tải nhật ký hoạt động" chips={6} rows={9} cols={2} thumb="avatar" />;
}
