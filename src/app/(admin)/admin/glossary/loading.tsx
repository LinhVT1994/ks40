import { ListSkeleton, crumbs } from '@/features/admin/components/AdminSkeleton';

export default function Loading() {
  return <ListSkeleton breadcrumb={crumbs('Thuật ngữ')} label="Đang tải thuật ngữ" tabs={5} action rows={9} cols={7} />;
}
