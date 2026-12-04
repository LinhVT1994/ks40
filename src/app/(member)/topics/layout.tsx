import type { Metadata } from 'next';
import { SITE_URL, ogCardUrl } from '@/lib/seo';

// The topics page is a client component, so its metadata lives here.
export const metadata: Metadata = {
  title: 'Chủ đề: lập trình, AI, DevOps, BIM, kết cấu',
  description: 'Tất cả chủ đề trên Lenote: lập trình, trí tuệ nhân tạo, DevOps & Cloud, khoa học dữ liệu, BIM & CAD, kết cấu, quản lý dự án. Chọn chủ đề để đọc bài viết và tra thuật ngữ.',
  keywords: ['chủ đề lập trình', 'học AI', 'DevOps Cloud', 'BIM CAD', 'kết cấu xây dựng', 'khoa học dữ liệu'],
  alternates: { canonical: '/topics' },
  openGraph: { title: 'Chủ đề trên Lenote', url: `${SITE_URL}/topics`, images: [ogCardUrl({ title: 'Tất cả chủ đề', topic: 'Chủ đề', desc: 'Lập trình, AI, DevOps, dữ liệu, BIM và kết cấu.' })] },
};

export default function TopicsLayout({ children }: { children: React.ReactNode }) {
  return children;
}
