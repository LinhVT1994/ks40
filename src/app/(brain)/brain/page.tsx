import Link from 'next/link';
import type { Metadata } from 'next';
import { Brain, FileText, MessagesSquare, Network, ScrollText } from 'lucide-react';
import { auth } from '@/auth';
import { SITE_URL } from '@/lib/seo';
import EmptyState from '@/components/shared/EmptyState';
import { parseListQuery } from '@/features/brain/lib/input';
import { listProjects, usage } from '@/features/brain/server/store';
import { fmtAgo, fmtBytes, fmtCount } from '@/features/brain/components/format';
import { brainLinks, redirectToLogin } from '@/features/brain/server/base';
import { BRAIN_PAGE } from '@/features/brain/components/BrainShell';

export const metadata: Metadata = { title: { absolute: 'Lenote Brain' } };

type Props = { searchParams: Promise<{ q?: string; cursor?: string }> };

export default async function BrainPage({ searchParams }: Props) {
  const [session, links] = await Promise.all([auth(), brainLinks()]);
  if (!session?.user?.id) return redirectToLogin(links.href('/'));
  const userId = session.user.id;
  const sp = await searchParams;
  const q = parseListQuery(new URLSearchParams({ limit: '30', ...(sp.q ? { q: sp.q } : {}), ...(sp.cursor ? { cursor: sp.cursor } : {}) }));
  const [projects, use] = await Promise.all([
    q.ok ? listProjects(userId, q.value) : { items: [], nextCursor: null },
    usage(userId),
  ]);
  const empty = use.usage.projects === 0;

  return (
    <div className={BRAIN_PAGE}>
      <p className="ui-eyebrow mb-4"><Brain className="h-4 w-4" /> Brain</p>
      <h1 className="text-3xl font-display font-bold text-zinc-800 dark:text-white tracking-tight">Bộ nhớ dự án</h1>
      <p className="text-zinc-500 mt-2 mb-8 text-sm max-w-2xl">
        Phiên chat, dữ liệu và nhật ký mà các công cụ của bạn (Revit add-in, MCP server, script…) gửi về bằng tài khoản Lenote.
        Chỉ bạn xem được.
      </p>

      {empty ? (
        <EmptyState art="drafts" title="Chưa có dự án nào"
          description="Khi một công cụ đăng nhập bằng Lenote và gửi dữ liệu, dự án sẽ hiện ở đây."
          action={<a href={`${links.onBrainHost ? SITE_URL : ''}/docs/brain-api.md`} target="_blank" rel="noopener" className="ui-pill ui-pill-primary">Tài liệu tích hợp</a>} />
      ) : (
        <>
          <dl className="mb-8 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {[
              ['Dự án', `${fmtCount(use.usage.projects)} / ${fmtCount(use.limits.projects)}`],
              ['Bản ghi', `${fmtCount(use.usage.records)} / ${fmtCount(use.limits.records)}`],
              ['Dung lượng bản ghi', `${fmtBytes(use.usage.recordBytes)} / ${fmtBytes(use.limits.recordBytes)}`],
              ['Nhật ký', `${fmtCount(use.usage.logs)} dòng`],
              ['File', `${fmtCount(use.usage.files)} · ${fmtBytes(use.usage.fileBytes)} / ${fmtBytes(use.limits.fileBytes)}`],
            ].map(([k, v]) => (
              <div key={k} className="ui-panel px-4 py-3">
                <dt className="text-xs text-zinc-500">{k}</dt>
                <dd className="mt-0.5 text-sm font-semibold tabular-nums text-zinc-800 dark:text-white">{v}</dd>
              </div>
            ))}
          </dl>

          <div className="mb-5 flex flex-wrap items-center gap-3">
            <form className="w-full sm:w-80" action={links.href('/')}>
              <input name="q" defaultValue={sp.q ?? ''} placeholder="Tìm dự án theo tên…"
                className="h-10 w-full rounded-full border border-line bg-white/70 dark:bg-white/5 px-4 text-sm outline-none focus:ring-2 focus:ring-primary/30" />
            </form>
            <Link href={links.href('/map')} className="ui-pill ui-pill-glass inline-flex h-10 items-center gap-2 px-4 text-sm">
              <Network className="h-4 w-4" /> Xem bộ não
            </Link>
          </div>

          {projects.items.length === 0 ? (
            <p className="py-12 text-center text-sm text-zinc-500">Không có dự án nào khớp “{sp.q}”.</p>
          ) : (
            <ul className="grid gap-3 sm:grid-cols-2">
              {projects.items.map(p => (
                <li key={p.id}>
                  <Link href={links.href(`/${p.id}`)} className="ui-panel block p-5 transition-shadow hover:shadow-lg">
                    <div className="flex items-start justify-between gap-3">
                      <h2 className="min-w-0 truncate text-base font-semibold text-zinc-800 dark:text-white">{p.name}</h2>
                      {p.status && <span className="shrink-0 rounded-md bg-primary/10 px-2 py-0.5 text-[11px] font-semibold text-primary">{p.status}</span>}
                    </div>
                    <p className="mt-1 text-xs text-zinc-500">Hoạt động {fmtAgo(p.lastActiveAt)}</p>
                    <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-xs text-zinc-600 dark:text-slate-300 tabular-nums">
                      <span className="inline-flex items-center gap-1.5"><MessagesSquare className="h-3.5 w-3.5 text-zinc-400" />{fmtCount(p.counts.sessions)} phiên</span>
                      <span className="inline-flex items-center gap-1.5"><FileText className="h-3.5 w-3.5 text-zinc-400" />{fmtCount(p.counts.records)} bản ghi</span>
                      <span className="inline-flex items-center gap-1.5"><ScrollText className="h-3.5 w-3.5 text-zinc-400" />{fmtCount(p.counts.logs)} log</span>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {projects.nextCursor && (
            <div className="mt-6 text-center">
              <Link href={`${links.href('/')}?${new URLSearchParams({ ...(sp.q ? { q: sp.q } : {}), cursor: projects.nextCursor })}`} className="ui-pill ui-pill-glass">Xem thêm</Link>
            </div>
          )}
        </>
      )}
    </div>
  );
}
