import Link from 'next/link';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ArrowRight, Bot, Braces, Copy, Lightbulb, Plus, Share2, Sparkles } from 'lucide-react';
import { SITE_NAME, SITE_URL, ogCardUrl } from '@/lib/seo';
import MarkdownViewer from '@/components/shared/MarkdownViewer';
import JsonLd from '@/components/shared/JsonLd';
import Avatar from '@/components/shared/Avatar';
import ShareMenu from '@/components/shared/ShareMenu';
import { auth } from '@/auth';
import { getPromptBySlug, isPromptLiked, relatedPrompts } from '@/features/tools/prompts/server/queries';
import PromptLikeButton from '@/features/tools/prompts/components/PromptLikeButton';
import PromptRunner from '@/features/tools/prompts/components/PromptRunner';
import PromptCard from '@/features/tools/prompts/components/PromptCard';
import { promptVariables } from '@/features/tools/prompts/lib/variables';

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const prompt = await getPromptBySlug(slug);
  if (!prompt) return {};
  const title = `Prompt: ${prompt.title}`;
  const image = ogCardUrl({ title: prompt.title, topic: prompt.topic ? `Prompt · ${prompt.topic.label}` : 'Prompt', desc: prompt.description });
  return {
    title,
    description: prompt.description,
    keywords: ['prompt', prompt.title, ...prompt.tags.map(t => t.tag.name), prompt.topic?.label ?? ''].filter(Boolean),
    alternates: { canonical: `/tools/prompts/${slug}` },
    openGraph: { title, description: prompt.description, url: `${SITE_URL}/tools/prompts/${slug}`, siteName: SITE_NAME, locale: 'vi_VN', images: [image] },
    twitter: { card: 'summary_large_image', title, description: prompt.description, images: [image] },
  };
}

export default async function PromptPage({ params }: Props) {
  const { slug } = await params;
  const prompt = await getPromptBySlug(slug);
  if (!prompt) notFound();
  const session = await auth();
  const [related, liked] = await Promise.all([relatedPrompts(prompt), isPromptLiked(prompt.id, session?.user?.id)]);
  const url = `${SITE_URL}/tools/prompts/${slug}`;
  const fieldCount = promptVariables(prompt.body).length;
  const topicColor = prompt.topic?.color ?? '#64748b';
  const updated = prompt.updatedAt.toLocaleDateString('vi-VN', { day: 'numeric', month: 'numeric', year: 'numeric' });

  return (
    <div className="mx-auto w-full max-w-[1160px] px-4 pb-20 md:px-8 animate-in fade-in duration-500">
      <JsonLd data={[{
        '@context': 'https://schema.org', '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Tiện ích', item: `${SITE_URL}/tools` },
          { '@type': 'ListItem', position: 2, name: 'Thư viện Prompt', item: `${SITE_URL}/tools/prompts` },
          { '@type': 'ListItem', position: 3, name: prompt.title, item: url },
        ],
      }]} />

      <nav className="pt-8 text-sm text-muted" aria-label="Breadcrumb">
        <Link href="/tools" className="hover:text-primary">Tiện ích</Link> <span className="mx-1">›</span>{' '}
        <Link href="/tools/prompts" className="hover:text-primary">Thư viện Prompt</Link>
      </nav>

      {/* Hero */}
      <header className="relative isolate mt-6 overflow-hidden rounded-[32px] border border-line px-6 py-9 md:px-10 md:py-12">
        <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 opacity-70 dark:opacity-40"
          style={{ background: `radial-gradient(60% 80% at 100% 0%, color-mix(in srgb, ${topicColor} 14%, transparent), transparent 70%), radial-gradient(50% 70% at 0% 100%, color-mix(in srgb, var(--color-primary) 9%, transparent), transparent 70%)` }} />
        <div className="flex flex-wrap items-center gap-2">
          {prompt.task && (
            <Link href={`/tools/prompts?task=${prompt.task.slug}`} className="rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-primary hover:bg-primary/15">
              {prompt.task.label}
            </Link>
          )}
          {prompt.topic && (
            <Link href={`/tools/prompts?topic=${prompt.topic.slug}`}
              className="inline-flex items-center gap-1.5 rounded-full bg-white/70 px-3 py-1 text-xs text-ink/80 ring-1 ring-inset ring-line hover:text-primary dark:bg-white/[0.06]">
              <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: topicColor }} />
              {prompt.topic.label}
            </Link>
          )}
        </div>
        <h1 className="mt-5 max-w-3xl text-3xl font-display font-medium leading-[1.12] tracking-tight text-ink md:text-[2.9rem]">{prompt.title}</h1>
        <p className="mt-4 max-w-2xl text-lg leading-relaxed text-muted">{prompt.description}</p>
        {prompt.tags.length > 0 && (
          <p className="mt-5 flex flex-wrap gap-2 text-sm">
            {prompt.tags.map(({ tag }) => (
              <Link key={tag.slug} href={`/tools/prompts?tag=${tag.slug}`}
                className="rounded-full bg-ink/[0.04] px-2.5 py-0.5 text-muted transition hover:bg-primary/10 hover:text-primary dark:bg-white/[0.06]">#{tag.name}</Link>
            ))}
          </p>
        )}
        <div className="mt-8 flex flex-wrap items-center justify-between gap-4 border-t border-line/70 pt-6">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-3 text-sm text-muted">
            {prompt.author && (
              <Link href={`/@${prompt.author.username ?? prompt.author.id}`} className="group flex items-center gap-2.5">
                <Avatar src={prompt.author.image} name={prompt.author.name} size={32} />
                <span className="leading-tight">
                  <span className="block text-xs">Đóng góp bởi</span>
                  <span className="font-medium text-ink group-hover:text-primary">{prompt.author.name}</span>
                </span>
              </Link>
            )}
            <span className="inline-flex items-center gap-1.5 tabular-nums"><Copy size={14} />{prompt.copyCount} lượt dùng</span>
            {fieldCount > 0 && <span className="inline-flex items-center gap-1.5 tabular-nums"><Braces size={14} />{fieldCount} chỗ cần điền</span>}
          </div>
          <div className="flex items-center gap-2">
            <PromptLikeButton promptId={prompt.id} initialLiked={liked} initialCount={prompt._count.likes} signedIn={!!session?.user} />
            <ShareMenu title={prompt.title} url={url}
              trigger={<span className="ui-pill ui-pill-glass inline-flex items-center gap-2"><Share2 size={15} />Chia sẻ</span>} />
          </div>
        </div>
      </header>

      <div className="mt-10 grid gap-8 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 space-y-10">
          <PromptRunner promptId={prompt.id} body={prompt.body} />

          {prompt.example && (
            <section>
              <h2 className="flex items-center gap-2 text-xl font-semibold tracking-tight text-ink"><Sparkles size={18} className="text-primary" />Kết quả mẫu</h2>
              <p className="mt-1 text-sm text-muted">Một câu trả lời AI đã đưa ra với prompt này.</p>
              <div className="mt-4 flex gap-3">
                <span className="mt-1 hidden h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-primary to-violet-500 text-white sm:flex"><Bot size={16} /></span>
                <div className="min-w-0 flex-1 rounded-3xl rounded-tl-md border border-line bg-white/70 p-5 md:p-6 dark:bg-white/[0.03]">
                  <div className="max-h-[36rem] overflow-auto"><MarkdownViewer content={prompt.example} compact leftAlign className="article-flow flow-small" /></div>
                </div>
              </div>
            </section>
          )}
        </div>

        <aside className="space-y-5 lg:sticky lg:top-24 lg:self-start">
          {prompt.whyItWorks && (
            <section className="rounded-3xl border border-amber-200/70 bg-amber-50/70 p-5 dark:border-amber-400/20 dark:bg-amber-400/[0.06]">
              <h2 className="flex items-center gap-2 text-[15px] font-semibold text-amber-900 dark:text-amber-200"><Lightbulb size={17} />Vì sao prompt này hiệu quả</h2>
              <div className="mt-3 text-amber-950/80 dark:text-amber-50/80"><MarkdownViewer content={prompt.whyItWorks} compact leftAlign className="article-flow flow-small flow-tinted" /></div>
            </section>
          )}

          <section className="rounded-3xl border border-line p-5">
            <h2 className="text-[15px] font-semibold text-ink">Cách dùng</h2>
            <ol className="mt-3 space-y-2.5 text-sm text-muted">
              {(fieldCount > 0 ? ['Điền các ô thông tin của bạn.', 'Xem lại prompt, bấm vào chỗ tô màu để sửa.', 'Copy, hoặc mở thẳng trong Claude, ChatGPT.'] : ['Đọc qua prompt, sửa nếu cần.', 'Copy, hoặc mở thẳng trong Claude, ChatGPT.']).map((t, i) => (
                <li key={t} className="flex gap-2.5"><span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-ink/[0.06] text-[11px] font-semibold text-ink tabular-nums dark:bg-white/10">{i + 1}</span>{t}</li>
              ))}
            </ol>
            <dl className="mt-5 space-y-2 border-t border-line pt-4 text-sm">
              {prompt.task && <div className="flex justify-between gap-3"><dt className="text-muted">Công việc</dt><dd className="text-ink">{prompt.task.label}</dd></div>}
              {prompt.topic && <div className="flex justify-between gap-3"><dt className="text-muted">Lĩnh vực</dt><dd className="text-ink">{prompt.topic.label}</dd></div>}
              <div className="flex justify-between gap-3"><dt className="text-muted">Cập nhật</dt><dd className="text-ink tabular-nums">{updated}</dd></div>
            </dl>
          </section>

          <Link href="/tools/prompts/new" className="group block rounded-3xl bg-gradient-to-br from-primary/10 to-violet-500/10 p-5 ring-1 ring-inset ring-primary/15 transition hover:ring-primary/30">
            <p className="flex items-center gap-2 text-[15px] font-semibold text-ink"><Plus size={16} className="text-primary" />Có prompt hay?</p>
            <p className="mt-1 text-sm text-muted">Chia sẻ với cộng đồng, kèm tên bạn.</p>
            <span className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-primary">Đóng góp prompt<ArrowRight size={14} className="transition-transform group-hover:translate-x-0.5" /></span>
          </Link>
        </aside>
      </div>

      {related.length > 0 && (
        <section className="mt-20">
          <div className="flex items-end justify-between gap-4">
            <h2 className="text-2xl font-display font-medium tracking-tight text-ink">Prompt cùng chủ đề</h2>
            {prompt.topic && <Link href={`/tools/prompts?topic=${prompt.topic.slug}`} className="ui-link text-sm">Xem tất cả ›</Link>}
          </div>
          <ul className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {related.map(p => <PromptCard key={p.id} prompt={p} />)}
          </ul>
        </section>
      )}
    </div>
  );
}
