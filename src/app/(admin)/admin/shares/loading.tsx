import { ListSkeleton, crumbs } from '@/features/admin/components/AdminSkeleton';

export default function Loading() {
  return <ListSkeleton breadcrumb={crumbs('Chia sẻ file')} label="Đang tải gói chia sẻ" action rows={5} cols={5} />;
}
