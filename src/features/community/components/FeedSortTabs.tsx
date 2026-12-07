import Link from 'next/link';
import { CARD } from '../lib/ui';
import { CircleCheck, CircleHelp, Clock } from 'lucide-react';

export type FeedSort = 'new' | 'open' | 'solved';

/**
 * ?sort= in the URL: "open" (Cần lời giải), "solved" (Đã có lời giải); anything else is "Mới nhất". The old "hot" (the
 * ranked Nổi bật, taken out) reads as "Mới nhất", so links to it still work.
 */
export const feedSort = (v: string | undefined): FeedSort => (v === 'open' || v === 'solved' ? v : 'new');

const LINE: Record<FeedSort, string> = {
  new: 'Câu hỏi và chia sẻ mới nhất',
  open: 'Câu hỏi chưa có lời giải: giúp một tay, hoặc nhờ AI của bạn',
  solved: 'Câu hỏi đã được giải: kho kinh nghiệm của cộng đồng',
};

/**
 * How the feed is read: "Mới nhất" (newest first), "Cần lời giải" (questions still waiting for an answer) or "Đã có lời
 * giải" (questions whose asker chose an answer). The choice is kept in the URL as ?sort=.
 */
export default function FeedSortTabs({ base, sort }: { base: string; sort: FeedSort }) {
  const tab = (key: FeedSort, icon: React.ReactNode, label: string) => (
    <Link href={key === 'new' ? base : `${base}?sort=${key}`} scroll={false} aria-current={sort === key ? 'page' : undefined}
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-1.5 text-[13px] font-medium transition ${sort === key
        ? 'bg-white text-ink shadow-sm dark:bg-white/15' : 'text-muted hover:text-ink'}`}>
      {icon}{label}
    </Link>
  );
  return (
    // A card like the columns either side, so the middle starts level with them.
    <div className={`${CARD} flex items-center justify-end gap-3 px-3 py-2 sm:justify-between sm:pl-5`}>
      <p className="hidden text-[13px] text-muted sm:block">{LINE[sort]}</p>
      <nav aria-label="Sắp xếp bảng tin" className="ui-segmented max-w-full overflow-x-auto [scrollbar-width:none]">
        {tab('new', <Clock className="h-3.5 w-3.5" />, 'Mới nhất')}
        {tab('open', <CircleHelp className={`h-3.5 w-3.5 ${sort === 'open' ? 'text-amber-500' : ''}`} />, 'Cần lời giải')}
        {tab('solved', <CircleCheck className={`h-3.5 w-3.5 ${sort === 'solved' ? 'text-emerald-500' : ''}`} />, 'Đã có lời giải')}
      </nav>
    </div>
  );
}
