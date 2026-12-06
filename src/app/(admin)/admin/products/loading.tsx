import { ListSkeleton, crumbs } from '@/features/admin/components/AdminSkeleton';

export default function Loading() {
  return <ListSkeleton breadcrumb={crumbs('Sản phẩm')} label="Đang tải sản phẩm" rows={5} cols={5} thumb="image" />;
}
