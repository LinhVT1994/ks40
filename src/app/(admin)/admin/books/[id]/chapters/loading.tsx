import { ListSkeleton, crumbs } from '@/features/admin/components/AdminSkeleton';

export default function Loading() {
  return <ListSkeleton breadcrumb={crumbs({ label: 'Nội dung', href: '/admin/documents' }, 'Sửa Chapters')} label="Đang tải các chương" action rows={8} cols={3} />;
}
