import Link from 'next/link';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ArrowRight, Copy, Flag, Plus, Share2, Users } from 'lucide-react';
import { SITE_NAME, SITE_URL, ogCardUrl } from '@/lib/seo';
import JsonLd from '@/components/shared/JsonLd';
import Avatar from '@/components/shared/Avatar';
import ShareMenu from '@/components/shared/ShareMenu';
import { getTeamBySlug, relatedTeams } from '@/features/tools/teams/server/queries';
import TeamFlow from '@/features/tools/teams/components/TeamFlow';
import TeamCard from '@/features/tools/teams/components/TeamCard';

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const team = await getTeamBySlug(slug);
  if (!team) return {};
  const title = `Đội AI: ${team.name}`;
  const image = ogCardUrl({ title: team.name, topic: team.topic ? `Đội AI · ${team.topic.label}` : 'Đội AI', desc: team.description });
  return {
    title, description: team.description,
    alternates: { canonical: `/tools/teams/${slug}` },
    openGraph: { title, description: team.description, url: `${SITE_URL}/tools/teams/${slug}`, siteName: SITE_NAME, locale: 'vi_VN', images: [image] },
    twitter: { card: 'summary_large_image', title, description: team.description, images: [image] },
  };
}

export default async function TeamPage({ params }: Props) {
  const { slug } = await params;
  const team = await getTeamBySlug(slug);
  if (!team) notFound();
  const related = await relatedTeams(team);
  const url = `${SITE_URL}/tools/teams/${slug}`;
  const topicColor = team.topic?.color ?? '#64748b';

  return (
    <div className="mx-auto w-full max-w-[1160px] px-4 pb-20 md:px-8 animate-in fade-in duration-500">
      <JsonLd data={[{
        '@context': 'https://schema.org', '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Tiện ích', item: `${SITE_URL}/tools` },
          { '@type': 'ListItem', position: 2, name: 'Đội AI', item: `${SITE_URL}/tools/teams` },
          { '@type': 'ListItem', position: 3, name: team.name, item: url },
        ],
      }]} />
      <nav className="pt-8 text-sm text-muted" aria-label="Breadcrumb">
        <Link href="/tools" className="hover:text-primary">Tiện ích</Link> <span className="mx-1">›</span>{' '}
        <Link href="/tools/teams" className="hover:text-primary">Đội AI</Link>
      </nav>

      <header className="relative isolate mt-6 overflow-hidden rounded-[32px] border border-line px-6 py-9 md:px-10 md:py-12">
        <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 opacity-70 dark:opacity-40"
          style={{ background: `radial-gradient(60% 80% at 100% 0%, color-mix(in srgb, ${topicColor} 14%, transparent), transparent 70%), radial-gradient(50% 70% at 0% 100%, color-mix(in srgb, var(--color-primary) 9%, transparent), transparent 70%)` }} />
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-primary"><Users size={13} />Đội {team.members.length} bot</span>
          {team.topic && (
            <Link href={`/tools/teams?topic=${team.topic.slug}`}
              className="inline-flex items-center gap-1.5 rounded-full bg-white/70 px-3 py-1 text-xs text-ink/80 ring-1 ring-inset ring-line hover:text-primary dark:bg-white/[0.06]">
              <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: topicColor }} />{team.topic.label}
            </Link>
          )}
        </div>
        <h1 className="mt-5 max-w-3xl text-3xl font-display font-medium leading-[1.12] tracking-tight text-ink md:text-[2.9rem]">{team.name}</h1>
        <p className="mt-4 max-w-2xl text-lg leading-relaxed text-muted">{team.description}</p>
        {team.outcome && <p className="mt-4 inline-flex items-center gap-2 text-[15px] text-ink"><Flag size={15} className="text-primary" /><span><span className="text-muted">Kết quả:</span> {team.outcome}</span></p>}
        <div className="mt-8 flex flex-wrap items-center justify-between gap-4 border-t border-line/70 pt-6">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-3 text-sm text-muted">
            {team.author && (
              <Link href={`/@${team.author.username ?? team.author.id}`} className="group flex items-center gap-2.5">
                <Avatar src={team.author.image} name={team.author.name} size={32} />
                <span className="leading-tight"><span className="block text-xs">Tạo bởi</span><span className="font-medium text-ink group-hover:text-primary">{team.author.name}</span></span>
              </Link>
            )}
            <span className="inline-flex items-center gap-1.5 tabular-nums"><Copy size={14} />{team.copyCount} lượt dùng</span>
          </div>
          <ShareMenu title={team.name} url={url} trigger={<span className="ui-pill ui-pill-glass inline-flex items-center gap-2"><Share2 size={15} />Chia sẻ</span>} />
        </div>
      </header>

      <div className="mt-10">
        <TeamFlow teamId={team.id} name={team.name} outcome={team.outcome} layout={team.layout} links={team.links} members={team.members} />
      </div>

      <Link href="/tools/teams/new" className="group mt-10 flex flex-wrap items-center justify-between gap-3 rounded-3xl bg-gradient-to-br from-primary/10 to-violet-500/10 p-5 ring-1 ring-inset ring-primary/15 transition hover:ring-primary/30 md:p-6">
        <span>
          <span className="flex items-center gap-2 text-[15px] font-semibold text-ink"><Plus size={16} className="text-primary" />Bạn có quy trình hay?</span>
          <span className="mt-1 block text-sm text-muted">Dựng thành một đội AI và chia sẻ với cộng đồng, kèm tên bạn.</span>
        </span>
        <span className="inline-flex items-center gap-1 text-sm font-medium text-primary">Tạo đội<ArrowRight size={14} className="transition-transform group-hover:translate-x-0.5" /></span>
      </Link>

      {related.length > 0 && (
        <section className="mt-20">
          <div className="flex items-end justify-between gap-4">
            <h2 className="text-2xl font-display font-medium tracking-tight text-ink">Đội cùng lĩnh vực</h2>
            {team.topic && <Link href={`/tools/teams?topic=${team.topic.slug}`} className="ui-link text-sm">Xem tất cả ›</Link>}
          </div>
          <ul className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{related.map(t => <TeamCard key={t.id} team={t} />)}</ul>
        </section>
      )}
    </div>
  );
}
