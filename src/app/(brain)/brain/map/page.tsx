import Link from 'next/link';
import type { Metadata } from 'next';
import { auth } from '@/auth';
import EmptyState from '@/components/shared/EmptyState';
import BrainMap from '@/features/brain/components/BrainMap';
import { fmtAgo } from '@/features/brain/components/format';
import { buildBrainGraph } from '@/features/brain/lib/graph';
import { brainLinks, redirectToLogin } from '@/features/brain/server/base';
import { graphData } from '@/features/brain/server/store';
import { BRAIN_PAGE_WIDE } from '@/features/brain/components/BrainShell';

export const metadata: Metadata = { title: 'Bộ não' };

export default async function BrainMapPage() {
  const [session, links] = await Promise.all([auth(), brainLinks()]);
  if (!session?.user?.id) return redirectToLogin(links.href('/map'));
  const data = await graphData(session.user.id);
  const graph = buildBrainGraph({
    projects: data.projects.map(p => ({ ...p, active: fmtAgo(p.lastActiveAt) })),
    sessions: data.sessions.map(s => ({ ...s, active: fmtAgo(s.lastAt) })),
    kinds: data.kinds, sources: data.sources, alerts: data.alerts,
    files: data.files.map(f => ({ ...f, active: fmtAgo(f.createdAt) })),
    memories: data.memories.map(m => ({ ...m, active: fmtAgo(m.updatedAt) })),
    memoryLinks: data.memoryLinks,
  }, links.href);

  return (
    <div className={BRAIN_PAGE_WIDE}>
      {/* No visible heading: the map takes the whole window below the header (the nav already says where you are). */}
      <h1 className="sr-only">Bộ não: mọi dự án, phiên chat, loại bản ghi và nguồn log</h1>
      {graph.nodes.length === 0 ? (
        <EmptyState art="drafts" title="Bộ não còn trống"
          description="Khi công cụ của bạn gửi dữ liệu về, các dự án sẽ hiện thành mạng lưới ở đây."
          action={<Link href={links.href('/')} className="ui-pill ui-pill-primary">Về danh sách dự án</Link>} />
      ) : (
        <BrainMap nodes={graph.nodes} links={graph.links} />
      )}
    </div>
  );
}
