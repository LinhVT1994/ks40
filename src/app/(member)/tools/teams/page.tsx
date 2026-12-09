import Link from 'next/link';
import type { Metadata } from 'next';
import { Plus, Search } from 'lucide-react';
import { auth } from '@/auth';
import { SITE_URL, ogCardUrl } from '@/lib/seo';
import EmptyState from '@/components/shared/EmptyState';
import { listTeams, teamTopics } from '@/features/tools/teams/server/queries';
import TeamCard from '@/features/tools/teams/components/TeamCard';

export const metadata: Metadata = {
  title: 'Đội AI',
  description: 'Đội AI trên Lenote: nhiều bot làm nối tiếp nhau, bot trước giao kết quả cho bot sau. Copy prompt từng bot hoặc chạy cả đội trong Claude, ChatGPT.',
  alternates: { canonical: '/tools/teams' },
  openGraph: { title: 'Đội AI trên Lenote', url: `${SITE_URL}/tools/teams`, images: [ogCardUrl({ title: 'Đội AI', topic: 'Tiện ích', desc: 'Nhiều bot AI chuyền việc cho nhau.' })] },
};

type Search = Promise<{ q?: string; topic?: string; page?: string }>;

export default async function TeamsPage({ searchParams }: { searchParams: Search }) {
  const sp = await searchParams;
  const q = sp.q?.trim() ?? '';
  const topic = sp.topic ?? '';
  const page = Math.max(1, Number(sp.page) || 1);
  const [session, { teams, total, totalPages }, topics] = await Promise.all([auth(), listTeams({ search: q, topic, page }), teamTopics()]);
  const href = (change: { q?: string; topic?: string }, p = 1) => {
    const s = new URLSearchParams();
    const next = { q, topic, ...change };
    for (const [k, v] of Object.entries(next)) if (v) s.set(k, v);
    if (p > 1) s.set('page', String(p));
    const qs = s.toString();
    return qs ? `/tools/teams?${qs}` : '/tools/teams';
  };

  return (
    <div className="mx-auto w-full max-w-[1200px] px-4 pb-16 md:px-8 animate-in fade-in duration-500">
      <nav className="pt-8 text-sm text-muted" aria-label="Breadcrumb">
        <Link href="/tools" className="hover:text-primary">Tiện ích</Link> <span className="mx-1">›</span> <span className="text-ink">Đội AI</span>
      </nav>
      <header className="ui-shop-head !pt-12">
        <h1>Đội AI<span>.</span></h1>
        <p>Nhiều bot làm nối tiếp nhau, bot trước làm xong thì giao kết quả cho bot sau. Copy prompt từng bot, hoặc chạy cả đội trong một lần với Claude, ChatGPT.</p>
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <Link href="/tools/teams/new" className="ui-pill ui-pill-primary inline-flex items-center gap-2"><Plus size={16} />Tạo đội</Link>
          {session?.user && <Link href="/tools/teams/mine" className="ui-pill ui-pill-glass">Đội của tôi</Link>}
        </div>
      </header>

      <div className="ui-shop-filters">
        <form action="/tools/teams" className="ui-shop-search">
          {topic && <input type="hidden" name="topic" value={topic} />}
          <Search className="pointer-events-none h-4 w-4 shrink-0 text-muted" />
          <input name="q" defaultValue={q} placeholder="Tìm đội hoặc tên bot" aria-label="Tìm đội"
            className="min-w-0 flex-1 bg-transparent text-[15px] text-ink outline-none placeholder:text-muted" />
        </form>
        {topics.length > 0 && (
          <nav className="ui-shop-chips" aria-label="Lĩnh vực">
            {[{ slug: '', label: 'Mọi lĩnh vực' }, ...topics].map(t => (
              <Link key={t.slug} href={href({ topic: t.slug })} scroll={false} aria-current={topic === t.slug ? 'page' : undefined}
                className={topic === t.slug ? 'is-active' : undefined}>{t.label}</Link>
            ))}
          </nav>
        )}
      </div>

      {teams.length === 0 ? (
        <EmptyState className="mt-14" art="search"
          title={q || topic ? 'Không có đội nào khớp' : 'Chưa có đội nào'}
          description={q || topic ? 'Thử từ khoá khác hoặc bỏ bớt bộ lọc.' : 'Hãy là người đầu tiên dựng một đội AI và chia sẻ với mọi người.'}
          action={q || topic
            ? <Link href="/tools/teams" className="ui-link text-[15px]">Xem tất cả đội ›</Link>
            : <Link href="/tools/teams/new" className="ui-pill ui-pill-primary inline-flex items-center gap-2"><Plus size={16} />Tạo đội</Link>} />
      ) : (
        <>
          <p className="mt-14 mb-6 text-sm text-muted">{q ? `${total} kết quả cho “${q}”` : `${total} đội`}</p>
          <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {teams.map(t => <TeamCard key={t.id} team={t} />)}
          </ul>
          {totalPages > 1 && (
            <nav className="mt-10 flex items-center justify-center gap-3" aria-label="Trang">
              {page > 1 ? <Link href={href({}, page - 1)} className="ui-pill ui-pill-glass">‹ Trước</Link> : <span />}
              <span className="text-sm text-muted tabular-nums">Trang {Math.min(page, totalPages)} / {totalPages}</span>
              {page < totalPages ? <Link href={href({}, page + 1)} className="ui-pill ui-pill-glass">Sau ›</Link> : <span />}
            </nav>
          )}
        </>
      )}
    </div>
  );
}
