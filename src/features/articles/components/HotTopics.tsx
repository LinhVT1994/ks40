import Link from 'next/link';
import { ArticleStatus } from '@prisma/client';
import { Flame } from 'lucide-react';
import { db } from '@/lib/db';

const WINDOW_DAYS = 30;
const LIMIT = 8;

/** Topics ranked by fresh activity: new articles weigh most, views of those articles break ties. */
async function getHotTopics() {
  const since = new Date(Date.now() - WINDOW_DAYS * 86_400_000);
  const rank = async (from?: Date) => {
    const rows = await db.article.groupBy({
      by: ['topicId'],
      where: { status: ArticleStatus.PUBLISHED, audience: { not: 'PRIVATE' }, topic: { enabled: true }, ...(from && { publishedAt: { gte: from } }) },
      _count: { _all: true },
      _sum: { viewCount: true },
    });
    return rows
      .map(r => ({ topicId: r.topicId, articles: r._count._all, views: r._sum.viewCount ?? 0 }))
      .sort((a, b) => (b.articles * 10 + b.views / 20) - (a.articles * 10 + a.views / 20));
  };

  // A quiet month would leave the strip thin: fall back to all-time activity.
  let ranked = await rank(since);
  const recent = ranked.length >= 4;
  if (!recent) ranked = await rank();
  ranked = ranked.slice(0, LIMIT);
  if (ranked.length === 0) return { topics: [], recent };

  const info = await db.topic.findMany({
    where: { id: { in: ranked.map(r => r.topicId) } },
    select: { id: true, slug: true, label: true, color: true, parent: { select: { label: true } } },
  });
  const byId = new Map(info.map(t => [t.id, t]));
  return {
    recent,
    topics: ranked.flatMap(r => {
      const t = byId.get(r.topicId);
      return t ? [{ ...t, articles: r.articles, views: r.views }] : [];
    }),
  };
}

const fmt = (n: number) => new Intl.NumberFormat('vi-VN', { notation: 'compact', maximumFractionDigits: 1 }).format(n);

/** "Chủ đề hot" strip on the signed-in home page. */
export default async function HotTopics() {
  const { topics, recent } = await getHotTopics();
  if (topics.length === 0) return null;

  return (
    <section aria-labelledby="hot-topics-heading" className="mb-12">
      <div className="ui-section-head">
        <h2 id="hot-topics-heading" className="inline-flex items-center gap-2">
          <Flame className="h-5 w-5 text-orange-500" /> Chủ đề hot
        </h2>
        <Link href="/topics">Tất cả chủ đề ›</Link>
      </div>
      <ol className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {topics.map((t, i) => {
          const color = t.color || '#64748b';
          return (
            <li key={t.id}>
              <Link href={`/topic/${t.slug}`} className="ui-glass-card group flex h-full items-center gap-3 rounded-2xl p-3.5">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-[15px] font-semibold tabular-nums"
                  style={{ backgroundColor: `${color}1f`, color }}>
                  {i + 1}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-semibold leading-tight tracking-tight text-ink transition-colors group-hover:text-primary">{t.label}</span>
                  <span className="mt-0.5 block truncate text-xs text-muted">
                    {t.articles} bài{recent ? ' mới' : ''}{t.views > 0 && ` · ${fmt(t.views)} lượt xem`}
                  </span>
                </span>
              </Link>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
