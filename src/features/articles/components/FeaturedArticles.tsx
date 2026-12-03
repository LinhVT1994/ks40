import Link from 'next/link';
import Image from 'next/image';
import { Clock } from 'lucide-react';
import type { ArticleCard } from '@/features/articles/actions/article';
import { getFeaturedArticles } from '@/features/articles/server/featured';

/** Stable 0–5 tint per topic for covers without an image. */
function hueOf(key: string) {
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0;
  return h % 6;
}

function Cover({ article, sizes, priority }: { article: ArticleCard; sizes: string; priority?: boolean }) {
  const src = article.cover || article.thumbnail;
  const position = (article.cover ? article.coverPosition : article.thumbnailPosition) ?? '50% 50%';
  return src ? (
    <Image src={src} alt="" fill sizes={sizes} priority={priority}
      className="object-cover transition-transform duration-700 ease-out group-hover:scale-[1.03]" style={{ objectPosition: position }} />
  ) : (
    <div className="ui-thumb-fallback" data-hue={hueOf(article.topic.slug)}><span>{article.topic.label}</span></div>
  );
}

/** "Nổi bật": one large story and three compact ones, Newsroom-style, on frosted panes. */
export default async function FeaturedArticles({ title = 'Nổi bật' }: { title?: string }) {
  const articles = await getFeaturedArticles(4);
  if (articles.length === 0) return null;
  const [lead, ...rest] = articles;

  return (
    <section aria-labelledby="featured-heading" className="ui-feat">
      <div className="ui-section-head">
        <h2 id="featured-heading">{title}</h2>
      </div>
      <div className="ui-feat-grid">
        <Link href={`/article/${lead.slug}`} className="ui-feat-lead group">
          <div className="ui-feat-lead-pic"><Cover article={lead} sizes="(max-width: 1024px) 100vw, 720px" priority /></div>
          <div className="ui-feat-lead-txt">
            <p className="ui-kicker">{lead.topic.label}</p>
            <h3>{lead.title}</h3>
            {lead.summary && <p className="ui-dek line-clamp-2">{lead.summary}</p>}
            <p className="ui-byline mt-3"><span>{lead.author.name}</span><span className="inline-flex items-center gap-1"><Clock className="h-3 w-3" />{lead.readTime} phút đọc</span></p>
          </div>
        </Link>
        <div className="ui-feat-side">
          {rest.map(a => (
            <Link key={a.id} href={`/article/${a.slug}`} className="ui-feat-item group">
              <div className="ui-feat-item-pic"><Cover article={a} sizes="120px" /></div>
              <div className="min-w-0">
                <p className="ui-kicker">{a.topic.label}</p>
                <h3>{a.title}</h3>
                <p className="ui-byline mt-1"><span className="inline-flex items-center gap-1"><Clock className="h-3 w-3" />{a.readTime} phút đọc</span></p>
              </div>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}
