import Link from 'next/link';
import type { Metadata } from 'next';
import { Bot, Clock, GitBranch, Globe2, History, Layers, Pin, Search, Sparkles, Tag, X } from 'lucide-react';
import { auth } from '@/auth';
import { cn } from '@/lib/utils';
import { SITE_URL } from '@/lib/seo';
import { BRAIN_STALE_DAYS, parseListQuery, parseMemoryQuery } from '@/features/brain/lib/input';
import { listMemories, listProjects, memoryFacets, memoryTreeRoots, recallMemories } from '@/features/brain/server/store';
import { brainLinks, redirectToLogin } from '@/features/brain/server/base';
import { BRAIN_PAGE } from '@/features/brain/components/BrainShell';
import { McpConnect } from '@/features/brain/components/McpConnect';
import { MemoryComposer, MemoryList } from '@/features/brain/components/Memory';
import { PathChain } from '@/features/brain/components/MemoryLinks';
import { kindLabel, plainText } from '@/features/brain/lib/ui';
import { fmtCount } from '@/features/brain/components/format';

export const metadata: Metadata = { title: 'Memory' };

type Props = { searchParams: Promise<{ project?: string; kind?: string; tag?: string; pinned?: string; q?: string; cursor?: string; ask?: string; review?: string }> };

/**
 * Memory: what AI agents and tools should remember between sessions (decisions, conventions, preferences,
 * facts). Filters on the left, the list on the right; agents read the same list through the API.
 */
export default async function BrainMemoryPage({ searchParams }: Props) {
  const [session, links] = await Promise.all([auth(), brainLinks()]);
  if (!session?.user?.id) return redirectToLogin(links.href('/memory'));
  const userId = session.user.id;
  const sp = await searchParams;

  const pq = parseListQuery(new URLSearchParams({ limit: '200' }));
  const [projects, facets, roots] = await Promise.all([pq.ok ? listProjects(userId, pq.value) : { items: [] }, memoryFacets(userId), memoryTreeRoots(userId)]);
  // An unknown project id would make the list throw "not found": treat it as no filter.
  const projectParam = sp.project === 'global' || projects.items.some(p => p.id === sp.project) ? sp.project : undefined;

  const review = sp.review === 'unreviewed' || sp.review === 'stale' || sp.review === 'replaced' ? sp.review : undefined;
  const q = parseListQuery(new URLSearchParams({ limit: '50', ...(sp.q ? { q: sp.q } : {}), ...(sp.kind ? { kind: sp.kind } : {}), ...(sp.cursor ? { cursor: sp.cursor } : {}) }));
  const mq = parseMemoryQuery(new URLSearchParams({
    ...(projectParam ? { project: projectParam, shared: 'false' } : {}), ...(sp.tag ? { tag: sp.tag } : {}), ...(sp.pinned === '1' ? { pinned: 'true' } : {}),
    // "Cần xem": tool-written and not looked over, untouched for long, or replaced (history).
    ...(review === 'unreviewed' ? { unreviewed: 'true' } : review === 'stale' ? { stale: 'true' } : review === 'replaced' ? { superseded: 'only' } : {}),
  }));
  const page = q.ok && mq.ok ? await listMemories(userId, q.value, mq.value) : { items: [], nextCursor: null };
  // "Hỏi Brain": matching memories plus what links them, in the chosen project (and shared ones).
  const ask = sp.ask?.trim().slice(0, 500) || '';
  const answers = ask ? await recallMemories(userId, ask, { project: projectParam && projectParam !== 'global' ? projectParam : null }) : null;

  const base = links.href('/memory');
  const prefix = links.href('/x').slice(0, -2);
  const url = (change: Record<string, string | undefined>) => {
    const next = { project: projectParam, kind: sp.kind, tag: sp.tag, pinned: sp.pinned, q: sp.q, review, ask: undefined as string | undefined, ...change };
    const qs = new URLSearchParams(Object.entries(next).filter((e): e is [string, string] => !!e[1]));
    return `${base}${qs.size ? `?${qs}` : ''}`;
  };
  const total = Object.values(facets.scopes).reduce((a, b) => a + b, 0);
  const options = projects.items.map(p => ({ id: p.id, name: p.name }));
  const withMemories = projects.items.filter(p => facets.scopes[p.id]);
  const filtered = !!(projectParam || sp.kind || sp.tag || sp.pinned || sp.q || review);
  const docs = `${links.onBrainHost ? SITE_URL : ''}/docs/brain-api.md`;

  const rail = 'flex h-8 w-full items-center gap-2 rounded-lg px-2.5 text-[13px] transition';
  const railOn = 'bg-white font-medium text-zinc-900 shadow-sm ring-1 ring-black/[0.04] dark:bg-white/10 dark:text-white';
  const railOff = 'text-zinc-600 hover:bg-white/60 hover:text-zinc-900 dark:text-slate-300 dark:hover:bg-white/5 dark:hover:text-white';
  const count = (n: number | undefined) => <span className="ml-auto text-[11px] tabular-nums text-zinc-400">{fmtCount(n ?? 0)}</span>;

  return (
    <div className={BRAIN_PAGE}>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight text-zinc-900 dark:text-white">Memory</h1>
          <p className="mt-1 max-w-2xl text-sm text-zinc-500">
            Những điều AI và công cụ cần nhớ giữa các phiên: quyết định, quy ước, sở thích. AI đọc và ghi qua MCP server riêng
            của Brain, hoặc qua <code className="rounded bg-zinc-500/10 px-1 py-0.5 text-[12px]">/api/brain/memories</code>.
          </p>
        </div>
        <div className="flex items-center gap-2">
        <McpConnect endpoint={`${SITE_URL}/api/brain/mcp`} docs={docs} />
        <form action={base} className="relative">
          {projectParam && <input type="hidden" name="project" value={projectParam} />}
          {sp.kind && <input type="hidden" name="kind" value={sp.kind} />}
          {sp.tag && <input type="hidden" name="tag" value={sp.tag} />}
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
          <input name="q" defaultValue={sp.q ?? ''} placeholder="Tìm trong memory…" aria-label="Tìm memory"
            className="h-9 w-64 rounded-full border border-line bg-white/70 pl-9 pr-3 text-sm dark:bg-white/5" />
        </form>
        </div>
      </div>

      <div className="mt-7 grid gap-8 lg:grid-cols-[220px_minmax(0,1fr)]">
        <aside className="space-y-6 lg:sticky lg:top-6 lg:self-start" aria-label="Bộ lọc">
          <div>
            <p className="mb-1.5 px-2.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">Phạm vi</p>
            <Link href={url({ project: undefined, cursor: undefined })} className={cn(rail, !projectParam ? railOn : railOff)}><Layers className="h-3.5 w-3.5 text-zinc-400" /> Tất cả {count(total)}</Link>
            <Link href={url({ project: 'global' })} className={cn(rail, projectParam === 'global' ? railOn : railOff)}><Globe2 className="h-3.5 w-3.5 text-zinc-400" /> Dùng chung {count(facets.scopes.global)}</Link>
            <Link href={url({ pinned: sp.pinned === '1' ? undefined : '1' })} className={cn(rail, sp.pinned === '1' ? railOn : railOff)}><Pin className="h-3.5 w-3.5 text-zinc-400" /> Đã ghim</Link>
            {withMemories.length > 0 && <div className="mx-2.5 my-2 h-px bg-line" />}
            {withMemories.map(p => (
              <Link key={p.id} href={url({ project: p.id })} title={p.name} className={cn(rail, projectParam === p.id ? railOn : railOff)}>
                <span className="min-w-0 flex-1 truncate">{p.name}</span>{count(facets.scopes[p.id])}
              </Link>
            ))}
          </div>

          <div>
            <p className="mb-1.5 px-2.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">Cần xem</p>
            {([
              ['unreviewed', Bot, 'AI ghi, chưa duyệt', facets.review.unreviewed, 'Do công cụ hay AI ghi, bạn chưa xem lại từ lần sửa cuối'],
              ['stale', Clock, 'Lâu chưa xem', facets.review.stale, `Không ai sửa hay xem lại trong ${BRAIN_STALE_DAYS} ngày`],
              ['replaced', History, 'Đã bị thay', facets.review.superseded, 'Bản cũ đã có bản mới thay, giữ làm lịch sử. Không hiện trong danh sách thường'],
            ] as const).map(([id, Icon, label, n, hint]) => (
              <Link key={id} href={url({ review: review === id ? undefined : id, cursor: undefined })} title={hint}
                className={cn(rail, review === id ? railOn : railOff)}>
                <Icon className={cn('h-3.5 w-3.5', id === 'unreviewed' && n > 0 ? 'text-amber-500' : 'text-zinc-400')} /> {label}
                <span className={cn('ml-auto text-[11px] tabular-nums', id === 'unreviewed' && n > 0 ? 'font-semibold text-amber-600 dark:text-amber-400' : 'text-zinc-400')}>{fmtCount(n)}</span>
              </Link>
            ))}
          </div>

          {facets.kinds.length > 0 && (
            <div>
              <p className="mb-1.5 px-2.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">Loại</p>
              {facets.kinds.map(k => (
                <Link key={k.kind} href={url({ kind: sp.kind === k.kind ? undefined : k.kind })} className={cn(rail, sp.kind === k.kind ? railOn : railOff)}>
                  {kindLabel(k.kind)}{count(k.count)}
                </Link>
              ))}
            </div>
          )}

          {facets.tags.length > 0 && (
            <div>
              <p className="mb-2 px-2.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">Thẻ</p>
              <div className="flex flex-wrap gap-1.5 px-1">
                {facets.tags.map(t => (
                  <Link key={t.tag} href={url({ tag: sp.tag === t.tag ? undefined : t.tag })}
                    className={cn('inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] transition',
                      sp.tag === t.tag ? 'border-primary/40 bg-primary/10 text-primary' : 'border-line text-zinc-500 hover:text-zinc-900 dark:hover:text-white')}>
                    <Tag className="h-2.5 w-2.5" />{t.tag}
                  </Link>
                ))}
              </div>
            </div>
          )}

          {roots.length > 0 && (
            <div>
              <p className="mb-1.5 px-2.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">Cây quyết định</p>
              {roots.map(t => (
                <Link key={t.id} href={links.href(`/memory/${t.id}`)} title={t.title} className={cn(rail, railOff)}>
                  <GitBranch className="h-3.5 w-3.5 shrink-0 text-zinc-400" /><span className="min-w-0 flex-1 truncate">{t.title}</span>
                </Link>
              ))}
            </div>
          )}
        </aside>

        <section className="min-w-0 space-y-4">
          <form action={base} className="flex items-center gap-2 rounded-2xl border border-primary/25 bg-primary/[0.03] p-1.5 pl-4 focus-within:ring-4 focus-within:ring-primary/10">
            {projectParam && <input type="hidden" name="project" value={projectParam} />}
            <Sparkles className="h-4 w-4 shrink-0 text-primary" />
            <input name="ask" defaultValue={ask} maxLength={500} aria-label="Hỏi Brain"
              placeholder={projectParam && projectParam !== 'global' ? 'Hỏi Brain về dự án này, ví dụ: dầm nhịp 9.6 m dùng tiết diện gì?' : 'Hỏi Brain, ví dụ: dầm nhịp 9.6 m dùng tiết diện gì?'}
              className="h-9 min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-zinc-400" />
            <button type="submit" className="ui-pill ui-pill-primary h-9 shrink-0 px-4 text-sm">Hỏi</button>
          </form>

          {answers && (
            <div className="ui-panel p-5">
              <div className="mb-4 flex items-center gap-2">
                <p className="text-sm font-semibold text-zinc-900 dark:text-white">Brain nhớ được {answers.length} điều liên quan</p>
                <Link href={url({})} className="ml-auto inline-flex items-center gap-1 text-xs text-zinc-500 hover:text-zinc-900 dark:hover:text-white"><X className="h-3.5 w-3.5" /> Đóng</Link>
              </div>
              {answers.length === 0 ? (
                <p className="text-sm text-zinc-500">Không có memory nào khớp câu hỏi. Thử từ khoá khác, hoặc ghi lại điều này khi đã có câu trả lời.</p>
              ) : (
                <ol className="space-y-2.5">
                  {answers.map((a, i) => (
                    <li key={a.memory.id} className={cn('rounded-2xl border border-line px-4 py-3', a.supersededBy && 'opacity-60')}>
                      <div className="flex items-center gap-2 text-[11px] text-zinc-500">
                        <span className="tabular-nums text-zinc-400">{i + 1}</span>
                        <span className="rounded-md bg-zinc-500/10 px-1.5 py-0.5 font-semibold uppercase tracking-wide">{kindLabel(a.memory.kind)}</span>
                        <span className={cn('rounded-md px-1.5 py-0.5 font-medium', a.reason === 'match' ? 'bg-primary/10 text-primary' : 'bg-zinc-500/10')}>{a.reason === 'match' ? 'khớp câu hỏi' : 'qua liên kết'}</span>
                        <span className="truncate">{a.memory.project?.name ?? 'Dùng chung'}</span>
                        <span className="ml-auto h-1.5 w-16 overflow-hidden rounded-full bg-zinc-500/10" title={`Độ liên quan ${a.score}`}>
                          <span className="block h-full rounded-full bg-primary" style={{ width: `${Math.min(100, (a.score / answers[0].score) * 100)}%` }} />
                        </span>
                      </div>
                      <Link href={links.href(`/memory/${a.memory.id}`)} className="mt-1 block text-[15px] font-semibold text-zinc-900 hover:text-primary dark:text-white">{a.memory.title}</Link>
                      <p className="mt-0.5 line-clamp-2 text-[13px] text-zinc-600 dark:text-slate-300">{plainText(a.memory.content)}</p>
                      {a.alsoIn > 0 && <p className="mt-1 text-[11px] text-zinc-400">Cùng nội dung ở {a.alsoIn} dự án khác</p>}
                      {a.supersededBy && <p className="mt-1 text-xs text-amber-700 dark:text-amber-300">Đã bị thay bởi “{a.supersededBy.title}”</p>}
                      {a.path.length > 1 && <div className="mt-2 border-t border-line pt-2"><PathChain path={a.path} prefix={prefix} compact /></div>}
                    </li>
                  ))}
                </ol>
              )}
            </div>
          )}

          <MemoryComposer projects={options} project={projectParam && projectParam !== 'global' ? projectParam : ''} prefix={prefix} />
          {review && (
            <p className="rounded-xl border border-line px-3.5 py-2.5 text-[13px] text-zinc-600 dark:text-slate-300">
              {review === 'unreviewed' && 'Những memory do AI hay công cụ ghi mà bạn chưa xem lại. Đúng thì bấm “Đã xem”, sai thì sửa hoặc xoá. Sửa cũng tính là đã xem.'}
              {review === 'stale' && `Không ai sửa hay xem lại trong ${BRAIN_STALE_DAYS} ngày. Còn đúng thì bấm “Đã xem” (nếu có) hoặc sửa; hết dùng thì xoá.`}
              {review === 'replaced' && 'Bản cũ đã có bản mới thay. Giữ để biết lịch sử vì sao đổi; AI và danh sách thường không dùng chúng nữa.'}
            </p>
          )}
          {filtered && (
            <p className="flex items-center gap-2 text-xs text-zinc-500">
              {page.items.length}{page.nextCursor ? '+' : ''} memory khớp bộ lọc · <Link href={base} className="text-primary hover:underline">bỏ lọc</Link>
            </p>
          )}
          {page.items.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-line px-6 py-16 text-center">
              <p className="text-sm font-medium text-zinc-700 dark:text-slate-200">{filtered ? 'Không có memory nào khớp.' : 'Chưa có memory nào.'}</p>
              {!filtered && <p className="mx-auto mt-1 max-w-md text-sm text-zinc-500">Ghi lại một quy ước hay quyết định ở ô trên, hoặc để agent tự ghi qua API khi nó học được điều gì đáng nhớ.</p>}
            </div>
          ) : (
            <MemoryList memories={page.items} projects={options} links={{ prefix }} />
          )}
          {page.nextCursor && (
            <div className="pt-2 text-center">
              <Link href={`${url({})}${url({}).includes('?') ? '&' : '?'}cursor=${page.nextCursor}`} className="ui-pill ui-pill-glass">Xem thêm</Link>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
