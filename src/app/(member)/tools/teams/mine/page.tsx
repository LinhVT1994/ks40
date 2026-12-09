import Link from 'next/link';
import type { Metadata } from 'next';
import type { ArticleStatus } from '@prisma/client';
import { AlertCircle, Plus, Users } from 'lucide-react';
import { requireMemberPage } from '@/features/tools/prompts/server/guard';
import { MY_STATUS } from '@/features/tools/prompts/components/MyPromptCard';
import { getMyTeamsAction } from '@/features/tools/teams/actions/manage';
import { MyTeamCard } from '@/features/tools/teams/components/TeamRows';

export const metadata: Metadata = { title: 'Đội của tôi', robots: { index: false, follow: false } };

const TABS: { key: 'all' | ArticleStatus; label: string }[] = [
  { key: 'all', label: 'Tất cả' },
  { key: 'REJECTED', label: MY_STATUS.REJECTED.label },
  { key: 'PENDING', label: MY_STATUS.PENDING.label },
  { key: 'PUBLISHED', label: MY_STATUS.PUBLISHED.label },
  { key: 'DRAFT', label: MY_STATUS.DRAFT.label },
];

const STEPS = [
  { title: 'Chia việc', desc: 'Tách một việc lớn thành vài bước, mỗi bước một bot.' },
  { title: 'Gửi duyệt', desc: 'Admin xem qua, góp ý nếu cần sửa.' },
  { title: 'Lên Lenote', desc: 'Đội hiện cho mọi người dùng, kèm tên bạn.' },
];

export default async function MyTeamsPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  await requireMemberPage('/tools/teams/mine');
  const [{ status }, teams] = await Promise.all([searchParams, getMyTeamsAction()]);
  const tab = TABS.find(t => t.key === status)?.key ?? 'all';
  const countOf = (k: (typeof TABS)[number]['key']) => (k === 'all' ? teams.length : teams.filter(t => t.status === k).length);
  const shown = tab === 'all' ? teams : teams.filter(t => t.status === tab);
  const rejected = countOf('REJECTED');

  return (
    <div className="mx-auto w-full max-w-[1080px] px-4 pb-20 md:px-8 animate-in fade-in duration-500">
      <nav className="pt-8 text-sm text-muted" aria-label="Breadcrumb">
        <Link href="/tools/teams" className="hover:text-primary">Đội AI</Link> <span className="mx-1">›</span> <span className="text-ink">Đội của tôi</span>
      </nav>
      <header className="mt-6 flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-3xl font-display font-medium tracking-tight text-ink md:text-4xl">Đội của tôi<span className="text-primary">.</span></h1>
          <p className="mt-2 text-[15px] text-muted">Các đội AI bạn đã tạo. Admin duyệt rồi đội mới hiện cho mọi người.</p>
        </div>
        <Link href="/tools/teams/new" className="ui-pill ui-pill-primary inline-flex w-fit shrink-0 items-center gap-2"><Plus size={16} />Tạo đội</Link>
      </header>

      {teams.length === 0 ? (
        <section className="mt-10 overflow-hidden rounded-[32px] border border-line bg-gradient-to-br from-primary/[0.06] via-transparent to-violet-500/[0.06] px-6 py-12 text-center md:px-12 md:py-16">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10 text-primary"><Users size={26} /></span>
          <h2 className="mt-5 text-2xl font-display font-medium tracking-tight text-ink">Dựng đội AI đầu tiên của bạn</h2>
          <p className="mx-auto mt-2 max-w-md text-[15px] text-muted">Có việc nào bạn hay nhờ AI làm qua nhiều bước? Dựng thành một đội để mọi người cùng dùng.</p>
          <ol className="mx-auto mt-10 grid max-w-3xl gap-4 text-left sm:grid-cols-3">
            {STEPS.map((s, i) => (
              <li key={s.title} className="rounded-2xl border border-line bg-white/70 p-4 dark:bg-white/[0.03]">
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-primary text-xs font-bold text-white">{i + 1}</span>
                <p className="mt-3 font-semibold text-ink">{s.title}</p>
                <p className="mt-1 text-sm text-muted">{s.desc}</p>
              </li>
            ))}
          </ol>
          <Link href="/tools/teams/new" className="ui-pill ui-pill-primary mt-10 inline-flex items-center gap-2"><Plus size={16} />Tạo đội</Link>
        </section>
      ) : (
        <>
          {rejected > 0 && tab !== 'REJECTED' && (
            <Link href="/tools/teams/mine?status=REJECTED" scroll={false}
              className="mt-8 flex items-center gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 transition hover:bg-rose-100/70 dark:border-rose-500/25 dark:bg-rose-500/10 dark:text-rose-200">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span className="flex-1"><span className="font-semibold">{rejected} đội cần sửa.</span> Admin đã để lại góp ý, sửa xong gửi lại là được.</span>
              <span className="font-medium">Xem ›</span>
            </Link>
          )}
          <nav className="mt-8 flex gap-1.5 overflow-x-auto border-b border-line pb-px" aria-label="Lọc theo trạng thái">
            {TABS.map(t => {
              const n = countOf(t.key);
              if (t.key !== 'all' && n === 0) return null;
              const on = tab === t.key;
              return (
                <Link key={t.key} href={t.key === 'all' ? '/tools/teams/mine' : `/tools/teams/mine?status=${t.key}`} scroll={false} aria-current={on ? 'page' : undefined}
                  className={`-mb-px inline-flex shrink-0 items-center gap-2 border-b-2 px-3 py-2.5 text-sm font-medium transition ${on ? 'border-primary text-ink' : 'border-transparent text-muted hover:text-ink'}`}>
                  {t.key !== 'all' && <span className={`h-1.5 w-1.5 rounded-full ${MY_STATUS[t.key].dot}`} />}
                  {t.label}
                  <span className={`rounded-full px-1.5 text-xs tabular-nums ${on ? 'bg-primary/10 text-primary' : 'bg-ink/[0.05] dark:bg-white/[0.08]'}`}>{n}</span>
                </Link>
              );
            })}
          </nav>
          {shown.length === 0 ? (
            <p className="mt-12 text-center text-[15px] text-muted">Không có đội nào ở mục này. <Link href="/tools/teams/mine" className="text-primary hover:underline">Xem tất cả</Link></p>
          ) : (
            <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{shown.map(t => <MyTeamCard key={t.id} team={t} />)}</ul>
          )}
        </>
      )}
    </div>
  );
}
