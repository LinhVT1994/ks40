import Link from 'next/link';
import Image from 'next/image';
import BrandLogo from '@/components/shared/BrandLogo';
import { ArrowRight, BookOpen, Clock, Store, Workflow, Library } from 'lucide-react';
import { ArticleStatus } from '@prisma/client';
import { db } from '@/lib/db';
import { getArticlesAction, type ArticleCard } from '@/features/articles/actions/article';
import { getEnabledTopicsAction } from '@/features/admin/actions/topic';

/** Stable 0–5 tint per topic for covers without an image. */
function hueOf(key: string) {
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0;
  return h % 6;
}

const fmt = new Intl.NumberFormat('vi-VN');

function Cover({ article, sizes, priority }: { article: ArticleCard; sizes: string; priority?: boolean }) {
  const src = article.cover || article.thumbnail;
  const position = (article.cover ? article.coverPosition : article.thumbnailPosition) ?? '50% 50%';
  return src ? (
    <Image src={src} alt="" fill sizes={sizes} priority={priority}
      className="object-cover transition-transform duration-700 ease-out group-hover:scale-[1.03]" style={{ objectPosition: position }} />
  ) : (
    <div className="ui-thumb-fallback text-xl" data-hue={hueOf(article.topic.slug)}><span>{article.topic.label}</span></div>
  );
}

function Byline({ article }: { article: ArticleCard }) {
  return (
    <p className="ui-byline mt-auto pt-4">
      <span>{article.author.name}</span>
      <span className="inline-flex items-center gap-1"><Clock className="h-3 w-3" />{article.readTime} phút đọc</span>
    </p>
  );
}

export default async function LandingPage() {
  const [{ articles }, topics, counts] = await Promise.all([
    getArticlesAction({ limit: 7 }),
    getEnabledTopicsAction(),
    Promise.all([
      db.article.count({ where: { status: ArticleStatus.PUBLISHED } }),
      db.glossaryTerm.count({ where: { status: ArticleStatus.PUBLISHED } }),
      db.product.count({ where: { status: 'PUBLISHED' } }),
    ]),
  ]);
  const [articleCount, termCount, productCount] = counts;
  const [lead, ...latest] = articles;
  const topTopics = [...topics]
    .filter(t => (t._count?.articles ?? 0) > 0)
    .sort((a, b) => (b._count?.articles ?? 0) - (a._count?.articles ?? 0))
    .slice(0, 14);

  return (
    <div className="ui-landing">
      {/* Hero */}
      <section className="ui-lp-hero">
        <div className="inline-flex items-center gap-2">
          <BrandLogo size={32} /><p className="ui-wordmark !text-[17px]">Lenote<span>.dev</span></p>
        </div>
        <h1>Kiến thức nghề.<br /><span>Viết rõ ràng.</span></h1>
        <p className="ui-lp-sub">
          Bài viết chuyên sâu về lập trình, dữ liệu, kết cấu và quản lý dự án, do người làm nghề viết cho người làm nghề.
        </p>
        <div className="ui-lp-actions">
          <Link href="/explore" className="ui-button">Đọc bài mới <ArrowRight className="h-4 w-4" /></Link>
          <Link href="/register" className="ui-link text-[17px]">Tạo tài khoản miễn phí ›</Link>
        </div>
        <dl className="ui-lp-facts">
          <div><dt>Bài viết</dt><dd>{fmt.format(articleCount)}</dd></div>
          <div><dt>Chủ đề</dt><dd>{fmt.format(topics.length)}</dd></div>
          {termCount >= 20 && <div><dt>Thuật ngữ</dt><dd>{fmt.format(termCount)}</dd></div>}
        </dl>
      </section>

      {/* Lead story */}
      {lead && (
        <section aria-labelledby="lp-lead" className="ui-lp-wrap">
          <Link href={`/article/${lead.slug}`} className="ui-lp-lead group">
            <div className="ui-lp-lead-pic"><Cover article={lead} sizes="(max-width: 900px) 100vw, 640px" priority /></div>
            <div className="ui-lp-lead-txt">
              <p className="ui-kicker">Bài mới nhất · {lead.topic.label}</p>
              <h2 id="lp-lead">{lead.title}</h2>
              {lead.summary && <p className="ui-dek line-clamp-4">{lead.summary}</p>}
              <Byline article={lead} />
            </div>
          </Link>
        </section>
      )}

      {/* Latest articles */}
      {latest.length > 0 && (
        <section aria-labelledby="lp-latest" className="ui-lp-wrap ui-lp-section">
          <div className="ui-section-head">
            <h2 id="lp-latest">Mới cập nhật</h2>
            <Link href="/explore">Xem tất cả ›</Link>
          </div>
          <div className="ui-lp-grid">
            {latest.map(a => (
              <Link key={a.id} href={`/article/${a.slug}`} className="ui-lp-card group">
                <div className="ui-lp-card-pic"><Cover article={a} sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 380px" /></div>
                <div className="ui-lp-card-txt">
                  <p className="ui-kicker">{a.topic.label}</p>
                  <h3>{a.title}</h3>
                  {a.summary && <p className="ui-dek line-clamp-2 text-[15px]">{a.summary}</p>}
                  <Byline article={a} />
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* What else lives here */}
      <section aria-labelledby="lp-more" className="ui-lp-wrap ui-lp-section">
        <h2 id="lp-more" className="ui-lp-center-title">Không chỉ là bài viết.</h2>
        <div className="ui-lp-tiles">
          <Link href="/explore" className="ui-lp-tile ui-lp-tile-wide group">
            <BookOpen className="ui-lp-tile-icon" />
            <h3>Đọc không xao nhãng.</h3>
            <p>Chữ to, dòng thoáng, không quảng cáo. Lưu bài, xem lại lịch sử đọc và theo dõi chủ đề bạn quan tâm.</p>
            <span className="ui-link">Bắt đầu đọc ›</span>
          </Link>
          <Link href="/glossary" className="ui-lp-tile group">
            <Library className="ui-lp-tile-icon" />
            <h3>Thuật ngữ.</h3>
            <p>{termCount >= 20 ? `${fmt.format(termCount)} khái niệm` : 'Các khái niệm chuyên ngành'}, giải thích ngắn gọn bằng tiếng Việt.</p>
            <span className="ui-link">Tra thuật ngữ ›</span>
          </Link>
          <Link href="/shop" className="ui-lp-tile group">
            <Store className="ui-lp-tile-icon" />
            <h3>Cửa hàng.</h3>
            <p>{productCount >= 20 ? `${fmt.format(productCount)} công cụ, template và plugin` : 'Công cụ, template và plugin'} từ chính các tác giả.</p>
            <span className="ui-link">Xem cửa hàng ›</span>
          </Link>
          <Link href="/mcp" className="ui-lp-tile ui-lp-tile-wide ui-lp-tile-dark group">
            <Workflow className="ui-lp-tile-icon" />
            <h3>Viết bài ngay từ Claude.</h3>
            <p>Kết nối Lenote qua MCP: soạn nháp, tra bài viết và thuật ngữ mà không rời cuộc trò chuyện.</p>
            <span className="ui-link">Tìm hiểu MCP ›</span>
          </Link>
        </div>
      </section>

      {/* Topics */}
      {topTopics.length > 0 && (
        <section aria-labelledby="lp-topics" className="ui-lp-wrap ui-lp-section">
          <div className="ui-section-head">
            <h2 id="lp-topics">Chủ đề</h2>
            <Link href="/topics">Tất cả chủ đề ›</Link>
          </div>
          <ul className="ui-lp-topics">
            {topTopics.map(t => (
              <li key={t.id}>
                <Link href={`/topic/${t.slug}`}>{t.label}<span>{t._count?.articles}</span></Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Closing call */}
      <section className="ui-lp-wrap ui-lp-section">
        <div className="ui-lp-cta">
          <h2>Bắt đầu với một bài viết.</h2>
          <p>Miễn phí. Không quảng cáo.</p>
          <div className="ui-lp-actions">
            <Link href="/register" className="ui-button">Tạo tài khoản</Link>
            <Link href="/explore" className="ui-link text-[17px]">Đọc mà không cần đăng nhập ›</Link>
          </div>
        </div>
      </section>
    </div>
  );
}
