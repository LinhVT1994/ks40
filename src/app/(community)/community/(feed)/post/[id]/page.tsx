import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { communityUrl } from '@/features/community/lib/host';
import { SITE_NAME, SITE_URL, ogCardUrl } from '@/lib/seo';
import { getPost, listComments, type FeedCommentView, type FeedPostView } from '@/features/community/server/community';
import { feedViewer } from '@/features/community/server/page-data';
import FeedPostCard from '@/features/community/components/FeedPostCard';
import JsonLd from '@/components/shared/JsonLd';
import { db } from '@/lib/db';
import { firstLenoteLink, withoutTrailingLink } from '@/features/community/lib/links';
import { previewOf } from '@/features/community/server/link-preview';
import { readableSpaces } from '@/features/community/server/community';

type Props = { params: Promise<{ id: string }> };

/** A post as plain text, for its title, description and structured data. */
const plain = (md: string) => md.replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[#>*_`~|-]+/g, ' ').replace(/\s+/g, ' ').trim();

/** The first words, cut at a word and never mid-word: what a search result shows as the post's title. */
function headline(text: string, max = 65) {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  return `${cut.slice(0, cut.lastIndexOf(' ') > 30 ? cut.lastIndexOf(' ') : max).replace(/[,.;:!?\s]+$/, '')}…`;
}

const absolute = (src: string) => (src.startsWith('/') ? `${SITE_URL}${src}` : src);
const person = (a: { name: string | null; username: string | null; id: string }) =>
  ({ '@type': 'Person', name: a.name ?? 'Thành viên', url: `${SITE_URL}/@${a.username || a.id}` });

/*
 * A public post is a page of its own for search engines: its first words lead the title (then the channel), its
 * picture is the share card, its comments are in the HTML, and it says what it is in structured data: a forum post
 * (DiscussionForumPosting), or for a question a Q&A page with its chosen answer. A group's post says nothing.
 */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const p = await db.feedPost.findFirst({
    where: { id, status: 'VISIBLE', space: { archived: false } },
    select: { content: true, images: true, question: true, createdAt: true, updatedAt: true, author: { select: { name: true } }, space: { select: { name: true, kind: true } } },
  });
  if (!p) return {};
  if (p.space.kind === 'GROUP') return { title: 'Bài trong nhóm', robots: { index: false, follow: false } };
  // A post that is only a Lenote link takes its title and line from the page it links to.
  const link = firstLenoteLink(p.content);
  const text = plain(withoutTrailingLink(p.content, link?.path));
  const shared = !text && link ? await previewOf(link.path, readableSpaces(null)) : null;
  const who = p.author.name ?? 'Thành viên';
  if (shared) {
    const title = `${shared.title} · ${p.space.name}`;
    const description = `${who} chia sẻ trên kênh ${p.space.name}: ${shared.title}${shared.description ? `. ${shared.description}` : ''}`.slice(0, 158);
    const image = p.images[0] ? absolute(p.images[0]) : shared.image ? absolute(shared.image) : ogCardUrl({ title: shared.title, topic: `Cộng đồng · ${p.space.name}`, author: who });
    const url = communityUrl(`/post/${id}`, SITE_URL);
    return {
      title, description, alternates: { canonical: url },
      openGraph: { title, description, url, siteName: SITE_NAME, type: 'article', locale: 'vi_VN', images: [image], publishedTime: p.createdAt.toISOString(), authors: [who], section: p.space.name },
      twitter: { card: 'summary_large_image', title, description, images: [image] },
    };
  }
  const title = text ? `${headline(text)} · ${p.space.name}` : `${p.question ? 'Câu hỏi' : 'Ảnh'} của ${who} · ${p.space.name}`;
  const lead = `${p.question ? 'Hỏi đáp' : who} trên kênh ${p.space.name}: ${text}`;
  const description = text
    ? (lead.length <= 158 ? lead : `${lead.slice(0, 157).replace(/\s\S*$/, '')}…`)
    : `${who} chia sẻ trên kênh ${p.space.name} của cộng đồng Lenote.`;
  const image = p.images[0] ? absolute(p.images[0]) : ogCardUrl({ title: headline(text, 80) || p.space.name, topic: `Cộng đồng · ${p.space.name}`, author: who });
  const url = communityUrl(`/post/${id}`, SITE_URL);
  return {
    title, description, alternates: { canonical: url },
    openGraph: {
      title, description, url, siteName: SITE_NAME, type: 'article', locale: 'vi_VN', images: [image],
      publishedTime: p.createdAt.toISOString(), modifiedTime: p.updatedAt.toISOString(), authors: [who], section: p.space.name,
    },
    twitter: { card: 'summary_large_image', title, description, images: [image] },
  };
}

/** What the post is, for search engines: a forum post with its comments, or a question with its answers. */
function structured(post: FeedPostView, comments: FeedCommentView[]) {
  const url = communityUrl(`/post/${post.id}`, SITE_URL);
  const text = plain(withoutTrailingLink(post.content, post.preview?.href));
  const name = headline(text, 110) || post.preview?.title || `Bài của ${post.author.name ?? 'thành viên'}`;
  const images = post.images.map(absolute);
  const channel = communityUrl(`/${post.space.slug}`, SITE_URL);
  const stats = [
    { '@type': 'InteractionCounter', interactionType: 'https://schema.org/LikeAction', userInteractionCount: post.likes },
    { '@type': 'InteractionCounter', interactionType: 'https://schema.org/CommentAction', userInteractionCount: post.comments },
  ];
  const comment = (c: FeedCommentView) => ({
    '@type': 'Comment', text: plain(c.content), datePublished: c.createdAt, author: person(c.author),
    url: `${url}#comment-${c.id}`, ...(c.parentId && { parentItem: { '@id': `${url}#comment-${c.parentId}` } }), '@id': `${url}#comment-${c.id}`,
  });
  const breadcrumbs = {
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: SITE_NAME, item: SITE_URL },
      { '@type': 'ListItem', position: 2, name: 'Cộng đồng', item: communityUrl('/', SITE_URL) },
      { '@type': 'ListItem', position: 3, name: post.space.name, item: channel },
      { '@type': 'ListItem', position: 4, name, item: url },
    ],
  };

  // A question with replies: Google's Q&A result. Its chosen answer is the accepted one, the others suggested.
  const top = comments.filter(c => !c.parentId);
  if (post.question && top.length > 0) {
    const answer = (c: FeedCommentView) => ({ '@type': 'Answer', text: plain(c.content), datePublished: c.createdAt, author: person(c.author), url: `${url}#comment-${c.id}`, upvoteCount: 0 });
    const accepted = post.answer ? top.find(c => c.id === post.answer!.id) : undefined;
    return [{
      '@context': 'https://schema.org', '@type': 'QAPage', url,
      mainEntity: {
        '@type': 'Question', name, text: text || name, datePublished: post.createdAt, author: person(post.author),
        answerCount: top.length, ...(images.length > 0 && { image: images }),
        ...(accepted && { acceptedAnswer: answer(accepted) }),
        suggestedAnswer: top.filter(c => c !== accepted).map(answer),
      },
    }, { '@context': 'https://schema.org', ...breadcrumbs }];
  }
  return [{
    '@context': 'https://schema.org', '@type': 'DiscussionForumPosting', '@id': url, url, mainEntityOfPage: url,
    headline: name, ...(text && { text }), datePublished: post.createdAt, author: person(post.author),
    ...(images.length > 0 && { image: images }), inLanguage: 'vi',
    isPartOf: { '@type': 'WebPage', name: post.space.name, url: channel },
    interactionStatistic: stats, ...(comments.length > 0 && { comment: comments.map(comment) }),
    ...(post.viaAi && { sdPublisher: { '@type': 'SoftwareApplication', name: post.aiClient ?? 'AI' } }),
  }, { '@context': 'https://schema.org', ...breadcrumbs }];
}

export default async function FeedPostPage({ params }: Props) {
  const { id } = await params;
  const v = await feedViewer();
  const post = await getPost(id, v.user);
  if (!post) notFound();
  const comments = await listComments(post.id, v.user);
  const text = plain(withoutTrailingLink(post.content, post.preview?.href)) || post.preview?.title || '';
  const isPublic = post.space.kind === 'CHANNEL' && !post.hidden;
  return (
    <div className="min-w-0">
      {isPublic && <JsonLd data={structured(post, comments)} />}
      {/* The page's heading for search engines and screen readers; the card shows the post itself. */}
      <h1 className="sr-only">{headline(text, 110) || `Bài của ${post.author.name ?? 'thành viên'} trên kênh ${post.space.name}`}</h1>
      <nav aria-label="Đường dẫn" className="mb-5">
        <Link href={`/community/${post.space.slug}`} className="group inline-flex items-center gap-2 text-sm text-muted hover:text-primary">
          <ArrowLeft size={15} className="transition-transform group-hover:-translate-x-0.5" />{post.space.icon ?? '#'} {post.space.name}
        </Link>
      </nav>
      <FeedPostCard post={post} signedIn={!!v.user} isAdmin={v.isAdmin} defaultOpen initialComments={comments} />
    </div>
  );
}
