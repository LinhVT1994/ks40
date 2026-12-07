'use client';

import Link from 'next/link';
import ReactMarkdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeSanitize from 'rehype-sanitize';
import { HASHTAG_RE, tagSlug } from '../lib/hashtags';
import { MENTION_RE } from '../lib/mentions';
import { useCommunityLinks } from './CommunityHost';
import { lenotePath } from '../lib/links';

type MdNode = { type: string; value?: string; url?: string; children?: MdNode[] };

/** A remark plugin: #hashtags in plain text become links to the feed filtered by that tag. Code and links are left alone. */
function remarkHashtags() {
  const walk = (node: MdNode) => {
    if (!node.children || node.type === 'link' || node.type === 'linkReference') return;
    node.children = node.children.flatMap(child => {
      if (child.type !== 'text' || !child.value?.includes('#')) { walk(child); return [child]; }
      const out: MdNode[] = [];
      let last = 0;
      for (const m of child.value.matchAll(HASHTAG_RE)) {
        const slug = tagSlug(m[2]);
        if (!slug || /^\d+$/.test(slug)) continue;
        const at = m.index + m[1].length;
        if (at > last) out.push({ type: 'text', value: child.value.slice(last, at) });
        out.push({ type: 'link', url: `/community?tag=${slug}`, children: [{ type: 'text', value: `#${m[2]}` }] });
        last = at + 1 + m[2].length;
      }
      if (!out.length) return [child];
      if (last < child.value.length) out.push({ type: 'text', value: child.value.slice(last) });
      return out;
    });
  };
  return (tree: MdNode) => walk(tree);
}

/** A remark plugin: @mentions in plain text become links to that member's page. */
function remarkMentions() {
  const walk = (node: MdNode) => {
    if (!node.children || node.type === 'link' || node.type === 'linkReference') return;
    node.children = node.children.flatMap(child => {
      if (child.type !== 'text' || !child.value?.includes('@')) { walk(child); return [child]; }
      const out: MdNode[] = [];
      let last = 0;
      for (const m of child.value.matchAll(MENTION_RE)) {
        const at = m.index + m[1].length;
        if (at > last) out.push({ type: 'text', value: child.value.slice(last, at) });
        out.push({ type: 'link', url: `/@${m[2].toLowerCase()}`, children: [{ type: 'text', value: `@${m[2]}` }] });
        last = at + 1 + m[2].length;
      }
      if (!out.length) return [child];
      if (last < child.value.length) out.push({ type: 'text', value: child.value.slice(last) });
      return out;
    });
  };
  return (tree: MdNode) => walk(tree);
}

/*
 * Markdown for feed posts: sized like a social post (15px, tight paragraphs), links in the brand colour,
 * no glossary underlines or article headings. Raw HTML is not rendered; what Markdown makes is sanitized.
 */

/** A link in a post: hashtags and @mentions as soft chips; community links short on the community host, Lenote links to the main site. */
function MdLink({ href, children }: { href?: string; children: React.ReactNode }) {
  const { c, m } = useCommunityLinks();
  // A full link to Lenote itself opens in place, like any link inside the site.
  const own = href && !href.startsWith('/') ? lenotePath(href) : null;
  if (own) href = own;
  if (!href?.startsWith('/')) {
    return <a href={href} target="_blank" rel="noopener noreferrer nofollow" className="font-medium text-primary underline-offset-2 hover:underline">{children}</a>;
  }
  const chip = href.startsWith('/community?tag=') || href.startsWith('/@');
  return (
    <Link href={href.startsWith('/community') ? c(href) : m(href)}
      className={chip ? '-mx-0.5 rounded-md px-0.5 font-medium text-primary no-underline transition hover:bg-primary/10' : 'font-medium text-primary hover:underline'}>{children}</Link>
  );
}

const components: Components = {
  p: ({ children }) => <p className="my-2 first:mt-0 last:mb-0">{children}</p>,
  h1: ({ children }) => <p className="mb-1.5 mt-3 text-[17px] font-semibold first:mt-0">{children}</p>,
  h2: ({ children }) => <p className="mb-1.5 mt-3 text-[16px] font-semibold first:mt-0">{children}</p>,
  h3: ({ children }) => <p className="mb-1 mt-3 font-semibold first:mt-0">{children}</p>,
  ul: ({ children }) => <ul className="my-2 list-disc space-y-1 pl-5 marker:text-muted">{children}</ul>,
  ol: ({ children }) => <ol className="my-2 list-decimal space-y-1 pl-5 marker:text-muted">{children}</ol>,
  li: ({ children }) => <li className="pl-0.5">{children}</li>,
  a: ({ href, children }) => <MdLink href={href}>{children}</MdLink>,
  strong: ({ children }) => <strong className="font-semibold text-ink">{children}</strong>,
  blockquote: ({ children }) => <blockquote className="my-2 border-l-[3px] border-primary/40 pl-3 text-ink/75">{children}</blockquote>,
  code: ({ className, children }) => className
    ? <code className={`${className} block`}>{children}</code>
    : <code className="rounded-md bg-ink/[0.06] px-1.5 py-0.5 font-mono text-[13px] dark:bg-white/10">{children}</code>,
  pre: ({ children }) => <pre className="my-2 overflow-x-auto rounded-xl bg-zinc-900 p-3.5 font-mono text-[13px] leading-relaxed text-zinc-100">{children}</pre>,
  hr: () => <hr className="my-3 border-line" />,
  // Images go in the post's own gallery; one written in the Markdown shows as a small inline picture.
  img: ({ src, alt }) => (typeof src === 'string'
    // eslint-disable-next-line @next/next/no-img-element
    ? <img src={src} alt={alt ?? ''} loading="lazy" className="my-2 max-h-80 rounded-xl" />
    : null),
  table: ({ children }) => <div className="my-2 overflow-x-auto"><table className="w-full text-sm">{children}</table></div>,
  th: ({ children }) => <th className="border-b border-line px-2 py-1.5 text-left font-semibold">{children}</th>,
  td: ({ children }) => <td className="border-b border-line/60 px-2 py-1.5">{children}</td>,
};

export default function FeedMarkdown({ content }: { content: string }) {
  return (
    <div className="break-words text-[1em] leading-[1.7] text-ink/90">
      <ReactMarkdown remarkPlugins={[remarkGfm, remarkHashtags, remarkMentions]} rehypePlugins={[rehypeSanitize]} components={components}>{content}</ReactMarkdown>
    </div>
  );
}
