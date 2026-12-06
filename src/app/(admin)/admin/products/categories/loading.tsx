import { ListSkeleton, crumbs } from '@/features/admin/components/AdminSkeleton';

export default function Loading() {
  return <ListSkeleton breadcrumb={crumbs({ label: 'Sản phẩm', href: '/admin/products' }, 'Danh mục')} label="Đang tải danh mục" action rows={6} cols={3} />;
}
