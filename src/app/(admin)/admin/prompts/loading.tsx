import { ListSkeleton, crumbs } from '@/features/admin/components/AdminSkeleton';

export default function Loading() {
  return <ListSkeleton breadcrumb={crumbs('Prompt')} label="Đang tải Prompt" action rows={6} cols={4} />;
}
