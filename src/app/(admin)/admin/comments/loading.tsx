import { ListSkeleton, crumbs } from '@/features/admin/components/AdminSkeleton';

export default function Loading() {
  return <ListSkeleton breadcrumb={crumbs('Bình luận')} label="Đang tải bình luận" chips={5} rows={6} cols={5} thumb="avatar" />;
}
