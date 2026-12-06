import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { ArrowLeft, ArrowRight, CircleHelp, GitBranch, Link2, Route, Sparkles } from 'lucide-react';
import { auth } from '@/auth';
import { cn } from '@/lib/utils';
import { parseListQuery } from '@/features/brain/lib/input';
import { BrainError, listProjects, memoryDetail } from '@/features/brain/server/store';
import { brainLinks, redirectToLogin } from '@/features/brain/server/base';
import { BRAIN_PAGE } from '@/features/brain/components/BrainShell';
import { MemoryList } from '@/features/brain/components/Memory';
import { LinkEditor, LinkGroups, PathFinder, TreeWalk } from '@/features/brain/components/MemoryLinks';
import { RELATION_LABEL } from '@/features/brain/lib/memoryGraph';
import { kindLabel } from '@/features/brain/lib/ui';

export const metadata: Metadata = { title: 'Memory' };

type Props = { params: Promise<{ id: string }> };

/**
 * One memory and the knowledge around it: why it exists and what it led to (its causal chain), the decision tree
 * it starts, what replaced it, its links (editable) and a path finder to any other memory.
 */
export default async function BrainMemoryDetailPage({ params }: Props) {
  const [session, links] = await Promise.all([auth(), brainLinks()]);
  const { id } = await params;
  if (!session?.user?.id) return redirectToLogin(links.href(`/memory/${id}`));
  const userId = session.user.id;

  const pq = parseListQuery(new URLSearchParams({ limit: '200' }));
  let d: Awaited<ReturnType<typeof memoryDetail>>;
  let projects: { id: string; name: string }[];
  try {
    const [detail, list] = await Promise.all([memoryDetail(userId, id), pq.ok ? listProjects(userId, pq.value) : { items: [] }]);
    d = detail;
    projects = list.items.map(p => ({ id: p.id, name: p.name }));
  } catch (e) {
    if (e instanceof BrainError && e.status === 404) notFound();
    throw e;
  }

  const prefix = links.href('/x').slice(0, -2);
  const href = (mid: string) => links.href(`/memory/${mid}`);
  const { memory: m, trace, tree } = d;
  const panel = 'ui-panel p-5';
  const heading = 'mb-3 flex items-center gap-2 text-sm font-semibold text-zinc-900 dark:text-white';

  const chain = (steps: typeof trace.why, out: boolean) => (
    <ol className="space-y-1.5">
      {steps.map(s => (
        <li key={s.id} style={{ paddingLeft: `${(s.depth - 1) * 18}px` }} className="flex items-baseline gap-2 text-sm">
          <span className="shrink-0 text-[11px] text-zinc-400">
            {s.depth > 1 ? '↳ ' : ''}{RELATION_LABEL[s.via][out ? 'out' : 'in']}{s.condition ? ` khi ${s.condition}` : ''}
          </span>
          <Link href={href(s.id)} className="min-w-0 truncate font-medium text-zinc-800 hover:text-primary dark:text-slate-100">{s.memory.title}</Link>
          <span className="shrink-0 text-[11px] text-zinc-400">{kindLabel(s.memory.kind)}</span>
        </li>
      ))}
    </ol>
  );

  return (
    <div className={BRAIN_PAGE}>
      <Link href={links.href('/memory')} className="inline-flex items-center gap-1.5 text-sm text-zinc-500 hover:text-zinc-900 dark:hover:text-white">
        <ArrowLeft className="h-4 w-4" /> Memory
      </Link>

      {trace.current && (
        <Link href={href(trace.current.id)}
          className="mt-4 flex items-center gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/[0.07] px-4 py-3 text-sm text-amber-800 transition hover:bg-amber-500/10 dark:text-amber-200">
          <Sparkles className="h-4 w-4 shrink-0" />
          <span className="min-w-0 flex-1">Memory này đã bị thay. Bản mới nhất: <strong className="font-semibold">{trace.current.title}</strong></span>
          <ArrowRight className="h-4 w-4 shrink-0" />
        </Link>
      )}

      {tree && (
        <section className={cn(panel, 'mt-4')}>
          <h2 className={heading}><GitBranch className="h-4 w-4 text-zinc-400" /> Cây quyết định</h2>
          <p className="-mt-1 mb-4 text-xs text-zinc-500">Chọn nhánh khớp với trường hợp đang làm, từng bước tới kết luận. Agent đi cây này qua <code className="text-[11px]">GET /api/brain/memories/{m.id}/tree</code>.</p>
          <TreeWalk tree={tree} prefix={prefix} />
        </section>
      )}

      <div className="mt-4 grid gap-6 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-6">
          <MemoryList memories={[m]} projects={projects} links={{ prefix }} />


          <section className={cn(panel, 'grid gap-6 md:grid-cols-2')}>
            <div className="min-w-0">
              <h2 className={heading}><CircleHelp className="h-4 w-4 text-zinc-400" /> Vì sao có memory này</h2>
              {trace.why.length ? chain(trace.why, false) : <p className="text-sm text-zinc-500">Chưa ghi lý do. Thêm liên kết “Có vì” ở bên cạnh.</p>}
            </div>
            <div className="min-w-0">
              <h2 className={heading}><ArrowRight className="h-4 w-4 text-zinc-400" /> Đã dẫn tới</h2>
              {trace.leadsTo.length ? chain(trace.leadsTo, true) : <p className="text-sm text-zinc-500">Chưa có hệ quả nào được ghi.</p>}
            </div>
          </section>
        </div>

        <aside className="min-w-0 space-y-6">
          <section className={panel}>
            <h2 className={heading}><Link2 className="h-4 w-4 text-zinc-400" /> Liên kết</h2>
            <LinkGroups id={m.id} out={d.links.out} inn={d.links.in} prefix={prefix} />
            <div className="mt-5 border-t border-line pt-4">
              <LinkEditor id={m.id} options={d.options} />
            </div>
          </section>

          <section className={panel}>
            <h2 className={heading}><Route className="h-4 w-4 text-zinc-400" /> Tìm đường</h2>
            <p className="-mt-1 mb-3 text-xs text-zinc-500">Memory này nối với memory khác ra sao: ưu tiên chuỗi liên kết, rồi thẻ chung, rồi cùng dự án.</p>
            <PathFinder id={m.id} options={d.options} prefix={prefix} />
          </section>
        </aside>
      </div>

    </div>
  );
}
