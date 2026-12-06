import { ListSkeleton, crumbs } from '@/features/admin/components/AdminSkeleton';

export default function Loading() {
  return <ListSkeleton breadcrumb={crumbs('Nội dung')} label="Đang tải danh sách bài viết" tabs={5} action rows={8} cols={7} thumb="image" />;
}
