import { ListSkeleton, crumbs } from '@/features/admin/components/AdminSkeleton';

export default function Loading() {
  return <ListSkeleton breadcrumb={crumbs('Thanh toán')} label="Đang tải thanh toán" stats={1} tabs={6} rows={5} cols={5} />;
}
