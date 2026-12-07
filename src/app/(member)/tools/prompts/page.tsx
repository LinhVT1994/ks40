import Link from 'next/link';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import type { Metadata } from 'next';
import { Plus, Search, X } from 'lucide-react';
import { auth } from '@/auth';
import { SITE_NAME, SITE_URL, ogCardUrl } from '@/lib/seo';
import JsonLd from '@/components/shared/JsonLd';
import EmptyState from '@/components/shared/EmptyState';
import { findTag, listPrompts, popularPromptTags, promptTasks, promptTopics } from '@/features/tools/prompts/server/queries';
import PromptCard from '@/features/tools/prompts/components/PromptCard';

type Filters = { q: string; topic: string; task: string; tag: string };
type SearchParams = Partial<Filters> & { page?: string; contribute?: string };

// generateMetadata and the page both read the filters: one query each per request.
const getTopics = cache(promptTopics);
const getTasks = cache(promptTasks);
const getTag = cache(findTag);

const BASE_TITLE = 'Thư viện Prompt tiếng Việt cho ChatGPT, Claude';
const BASE_DESC = 'Prompt mẫu tiếng Việt cho Claude, ChatGPT theo chủ đề: lập trình, BIM, tài chính, marketing, viết lách. Điền thông tin của bạn rồi copy hoặc mở thẳng trong AI. Miễn phí.';

const FAQ = [
  { q: 'Prompt là gì?', a: 'Prompt là câu lệnh bạn gửi cho AI như ChatGPT, Claude. Prompt càng rõ vai trò, bối cảnh và kết quả mong muốn thì câu trả lời càng sát nhu cầu.' },
  { q: 'Dùng prompt trong thư viện thế nào?', a: 'Mở một prompt, điền thông tin của bạn vào các ô trống, rồi bấm Copy hoặc mở thẳng trong Claude, ChatGPT. Thông tin bạn điền chỉ nằm trên máy bạn.' },
  { q: 'Prompt có miễn phí không?', a: 'Có. Mọi prompt trong thư viện đều miễn phí, do thành viên Lenote đóng góp và được admin duyệt trước khi đăng.' },
  { q: 'Tôi có thể đóng góp prompt không?', a: 'Có. Đăng nhập rồi bấm “Đóng góp prompt”. Prompt được duyệt sẽ hiện trong thư viện kèm tên bạn.' },
];

/**
 * What the filters on this URL mean for search engines. A single topic, task or tag is a landing page worth indexing,
 * with its own title and canonical; a search, a mix of filters or an unknown slug is not, and is kept out of the index.
 */
async function describeFilters(params: SearchParams) {
  const f = { q: params.q?.trim() ?? '', topic: params.topic ?? '', task: params.task ?? '', tag: params.tag ?? '' };
  const page = Math.max(1, Number(params.page) || 1);
  const [topics, tasks, tag] = await Promise.all([getTopics(), getTasks(), getTag(f.tag)]);
  const topic = f.topic ? topics.find(t => t.slug === f.topic) : undefined;
  const task = f.task ? tasks.find(t => t.slug === f.task) : undefined;
  const used = [f.topic, f.task, f.tag].filter(Boolean).length;
  const unknown = (f.topic && !topic) || (f.task && !task) || (f.tag && !tag);

  let heading = 'Thư viện Prompt';
  let title = BASE_TITLE;
  let description = BASE_DESC;
  let path = '/tools/prompts';
  if (used === 1 && !unknown) {
    if (topic) {
      heading = `Prompt ${topic.label}`;
      title = `Prompt ${topic.label} tiếng Việt cho ChatGPT, Claude`;
      description = `Prompt mẫu tiếng Việt về ${topic.label} cho ChatGPT, Claude. Điền thông tin của bạn rồi copy hoặc mở thẳng trong AI.`;
      path = `/tools/prompts?topic=${f.topic}`;
    } else if (task) {
      heading = `Prompt ${task.label.toLowerCase()}`;
      title = `Prompt ${task.label.toLowerCase()} tiếng Việt cho ChatGPT, Claude`;
      description = `Prompt mẫu tiếng Việt giúp ${task.label.toLowerCase()} với ChatGPT, Claude. Điền thông tin của bạn rồi copy hoặc mở thẳng trong AI.`;
      path = `/tools/prompts?task=${f.task}`;
    } else if (tag) {
      heading = `Prompt #${tag.name}`;
      title = `Prompt ${tag.name} tiếng Việt cho ChatGPT, Claude`;
      description = `Tổng hợp prompt tiếng Việt về ${tag.name} cho ChatGPT, Claude. Điền thông tin của bạn rồi copy hoặc mở thẳng trong AI.`;
      path = `/tools/prompts?tag=${f.tag}`;
    }
  }
  const indexable = !f.q && !unknown && used <= 1;
  if (page > 1) {
    title = `${title} · Trang ${page}`;
    path += `${path.includes('?') ? '&' : '?'}page=${page}`;
  }
  return { f, page, heading, title, description, path, indexable, landing: used === 1 && !unknown, tag, topics, tasks };
}

export async function generateMetadata({ searchParams }: { searchParams: Promise<SearchParams> }): Promise<Metadata> {
  const d = await describeFilters(await searchParams);
  const url = `${SITE_URL}${d.path}`;
  const image = ogCardUrl({ title: d.heading, topic: 'Tiện ích', desc: 'Prompt mẫu tiếng Việt cho Claude, ChatGPT.' });
  return {
    title: d.title,
    description: d.description,
    keywords: ['prompt tiếng Việt', 'thư viện prompt', 'prompt ChatGPT', 'prompt Claude', 'prompt mẫu', 'câu lệnh AI', ...(d.landing ? [d.heading] : [])],
    alternates: { canonical: d.indexable ? d.path : '/tools/prompts' },
    robots: d.indexable ? undefined : { index: false, follow: true },
    openGraph: { title: d.title, description: d.description, url, siteName: SITE_NAME, locale: 'vi_VN', type: 'website', images: [image] },
    twitter: { card: 'summary_large_image', title: d.title, description: d.description, images: [image] },
  };
}

export default async function PromptsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const params = await searchParams;
  // Old links opened a contribute dialog here; contributing now has its own page.
  if (params.contribute === '1') redirect('/tools/prompts/new');
  const seo = await describeFilters(params);
  const { f, page, topics, tasks, tag: activeTag } = seo;
  const [{ prompts, total, totalPages }, tags, session] = await Promise.all([
    listPrompts({ search: f.q, topic: f.topic, task: f.task, tag: f.tag, page }),
    popularPromptTags(),
    auth(),
  ]);
  const pageUrl = `${SITE_URL}${seo.path}`;
  const jsonLd: Record<string, unknown>[] = [{
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: seo.heading,
    description: seo.description,
    url: pageUrl,
    inLanguage: 'vi',
    isPartOf: { '@type': 'WebSite', name: SITE_NAME, url: SITE_URL },
    mainEntity: {
      '@type': 'ItemList',
      numberOfItems: total,
      itemListElement: prompts.map((p, i) => ({
        '@type': 'ListItem', position: (page - 1) * 24 + i + 1, url: `${SITE_URL}/tools/prompts/${p.slug}`, name: p.title,
      })),
    },
    breadcrumb: {
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Tiện ích', item: `${SITE_URL}/tools` },
        { '@type': 'ListItem', position: 2, name: 'Thư viện Prompt', item: `${SITE_URL}/tools/prompts` },
        ...(seo.landing ? [{ '@type': 'ListItem', position: 3, name: seo.heading, item: pageUrl }] : []),
      ],
    },
  }];
  const showFaq = !f.q && !f.topic && !f.task && !f.tag && page === 1;
  if (showFaq) jsonLd.push({
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: FAQ.map(x => ({ '@type': 'Question', name: x.q, acceptedAnswer: { '@type': 'Answer', text: x.a } })),
  });

  /** This page's URL with some filters changed; changing a filter goes back to page 1. */
  const href = (change: Partial<Filters>, p = 1) => {
    const next = { ...f, ...change };
    const s = new URLSearchParams();
    for (const [k, v] of Object.entries(next)) if (v) s.set(k, v);
    if (p > 1) s.set('page', String(p));
    const qs = s.toString();
    return qs ? `/tools/prompts?${qs}` : '/tools/prompts';
  };
  const filtered = !!(f.q || f.topic || f.task || f.tag);

  return (
    <div className="mx-auto w-full max-w-[1200px] px-4 pb-16 md:px-8 animate-in fade-in duration-500">
      <JsonLd data={jsonLd} />
      <nav className="pt-8 text-sm text-muted" aria-label="Breadcrumb">
        <Link href="/tools" className="hover:text-primary">Tiện ích</Link> <span className="mx-1">›</span> {seo.landing
          ? <><Link href="/tools/prompts" className="hover:text-primary">Thư viện Prompt</Link> <span className="mx-1">›</span> <span className="text-ink">{seo.heading}</span></>
          : <span className="text-ink">Thư viện Prompt</span>}
      </nav>
      <header className="ui-shop-head !pt-12">
        <h1>{seo.heading}<span>.</span></h1>
        <p>{seo.landing ? seo.description : 'Prompt mẫu tiếng Việt cho ChatGPT, Claude theo chủ đề, do thành viên Lenote đóng góp. Điền thông tin của bạn vào chỗ trống, rồi copy hoặc mở thẳng trong AI.'}</p>
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <Link href="/tools/prompts/new" className="ui-pill ui-pill-primary inline-flex items-center gap-2"><Plus size={16} />Đóng góp prompt</Link>
          {session?.user && <Link href="/tools/prompts/mine" className="ui-pill ui-pill-glass">Prompt của tôi</Link>}
        </div>
      </header>

      <div className="ui-shop-filters">
        <form action="/tools/prompts" className="ui-shop-search">
          {(['topic', 'task', 'tag'] as const).map(k => f[k] && <input key={k} type="hidden" name={k} value={f[k]} />)}
          <Search className="pointer-events-none w-4 h-4 shrink-0 text-muted" />
          <input name="q" defaultValue={f.q} placeholder="Tìm prompt hoặc tag" aria-label="Tìm prompt"
            className="min-w-0 flex-1 bg-transparent text-[15px] text-ink outline-none placeholder:text-muted" />
        </form>
        {tasks.length > 0 && (
          <nav className="ui-shop-chips" aria-label="Loại công việc">
            {[{ slug: '', label: 'Mọi công việc' }, ...tasks].map(t => (
              <Link key={t.slug} href={href({ task: t.slug })} scroll={false} aria-current={f.task === t.slug ? 'page' : undefined}
                className={f.task === t.slug ? 'is-active' : undefined}>{t.label}</Link>
            ))}
          </nav>
        )}
        {topics.length > 0 && (
          <nav className="ui-shop-chips" aria-label="Lĩnh vực">
            {[{ slug: '', label: 'Mọi lĩnh vực' }, ...topics].map(t => (
              <Link key={t.slug} href={href({ topic: t.slug })} scroll={false} aria-current={f.topic === t.slug ? 'page' : undefined}
                className={f.topic === t.slug ? 'is-active' : undefined}>{t.label}</Link>
            ))}
          </nav>
        )}
        {(tags.length > 0 || activeTag) && (
          <nav className="flex max-w-3xl flex-wrap justify-center gap-x-3 gap-y-1.5 text-sm" aria-label="Tag">
            {activeTag && !tags.some(t => t.slug === activeTag.slug) && (
              <span className="font-medium text-primary">#{activeTag.name}</span>
            )}
            {tags.map(t => (
              <Link key={t.slug} href={href({ tag: f.tag === t.slug ? '' : t.slug })} scroll={false}
                className={f.tag === t.slug ? 'font-medium text-primary' : 'text-muted hover:text-primary'}>#{t.name}</Link>
            ))}
            {f.tag && <Link href={href({ tag: '' })} scroll={false} className="inline-flex items-center gap-0.5 text-muted hover:text-primary"><X size={13} />Bỏ tag</Link>}
          </nav>
        )}
      </div>

      {prompts.length === 0 ? (
        <EmptyState className="mt-14" art="search" title="Chưa có prompt nào ở đây" description="Thử từ khoá khác hoặc bỏ bớt bộ lọc."
          action={filtered ? <Link href="/tools/prompts" className="ui-link text-[15px]">Xem tất cả prompt ›</Link> : undefined} />
      ) : (
        <>
          <p className="mt-14 mb-6 text-sm text-muted">
            {f.q ? `${total} kết quả cho “${f.q}”` : `${total} prompt`}{activeTag ? ` với tag #${activeTag.name}` : ''}
          </p>
          <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {prompts.map(p => <PromptCard key={p.id} prompt={p} />)}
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
      {showFaq && (
        <section className="mx-auto mt-24 max-w-3xl" aria-labelledby="prompt-faq">
          <h2 id="prompt-faq" className="text-center text-2xl font-display font-medium tracking-tight text-ink">Câu hỏi thường gặp</h2>
          <div className="mt-8 divide-y divide-line rounded-3xl border border-line">
            {FAQ.map(x => (
              <details key={x.q} className="group px-5 py-4 md:px-6">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-[15px] font-semibold text-ink [&::-webkit-details-marker]:hidden">
                  <h3>{x.q}</h3><Plus size={16} className="shrink-0 text-muted transition-transform group-open:rotate-45" />
                </summary>
                <p className="mt-2 text-[15px] leading-relaxed text-muted">{x.a}</p>
              </details>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
