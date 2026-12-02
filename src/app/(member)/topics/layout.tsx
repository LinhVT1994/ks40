import type { Metadata } from 'next';
import { SITE_URL } from '@/lib/seo';

// The topics page is a client component, so its metadata lives here.
export const metadata: Metadata = {
  title: 'Chủ đề',
  description: 'Tất cả chủ đề trên Lenote: công nghệ thông tin, xây dựng & BIM, tài chính, y tế, giáo dục... Chọn ngành để đọc bài viết và tra thuật ngữ.',
  alternates: { canonical: '/topics' },
  openGraph: { title: 'Chủ đề trên Lenote', url: `${SITE_URL}/topics` },
};

export default function TopicsLayout({ children }: { children: React.ReactNode }) {
  return children;
}
