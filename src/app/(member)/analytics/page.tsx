import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { auth } from '@/auth';
import EmptyState from '@/components/shared/EmptyState';
import WriterAnalyticsView from '@/features/member/components/WriterAnalyticsView';
import { ANALYTICS_RANGES, getWriterAnalytics, type AnalyticsRange } from '@/features/member/server/analytics';

export const metadata: Metadata = {
  title: 'Hiệu suất bài viết',
  robots: { index: false, follow: false },
};

type Props = { searchParams: Promise<{ days?: string; article?: string }> };

export default async function WriterAnalyticsPage({ searchParams }: Props) {
  const session = await auth();
  const user = session?.user as { id?: string; role?: string; canWrite?: boolean } | undefined;
  if (!user?.id) redirect('/login?callbackUrl=/analytics');
  if (!user.canWrite && user.role !== 'ADMIN') redirect('/me');

  const { days: daysParam, article } = await searchParams;
  const days = (ANALYTICS_RANGES.find(d => String(d) === daysParam) ?? 30) as AnalyticsRange;

  const data = await getWriterAnalytics(user.id, days, article || undefined);
  if (!data) notFound(); // not one of this writer's published articles

  return (
    <div className="mx-auto w-full max-w-[1200px] px-4 py-8 animate-in fade-in duration-500 sm:px-6 md:py-10 lg:px-8">
      {data.articles.length === 0 ? (
        <EmptyState art="articles" title="Chưa có bài nào để phân tích" description="Khi bài viết đầu tiên được đăng, lượt xem và tương tác của nó sẽ hiện ở đây."
          action={<Link href="/write" className="ui-pill ui-pill-primary">Viết bài mới</Link>} />
      ) : (
        <WriterAnalyticsView data={data} />
      )}
    </div>
  );
}
