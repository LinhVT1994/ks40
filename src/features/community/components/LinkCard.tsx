'use client';

import Link from 'next/link';
import { BookOpen, FileText, MessageSquare, ShoppingBag, Sparkles } from 'lucide-react';
import type { LinkPreview } from '../server/link-preview';
import { useCommunityLinks } from './CommunityHost';

/*
 * The card of a Lenote link in a post, like a shared link on a social feed: the page's picture across the top, then
 * what it is, its title, a line about it and who made it. Without a picture, a small icon for its kind sits beside it.
 */

const ICON = { article: FileText, glossary: BookOpen, prompt: Sparkles, product: ShoppingBag, post: MessageSquare } as const;
const TINT = {
  article: 'bg-primary/10 text-primary', glossary: 'bg-emerald-500/10 text-emerald-600', prompt: 'bg-violet-500/10 text-violet-600',
  product: 'bg-amber-500/10 text-amber-600', post: 'bg-sky-500/10 text-sky-600',
} as const;

export default function LinkCard({ preview, still = false }: { preview: LinkPreview; still?: boolean }) {
  const { c, m } = useCommunityLinks();
  const href = preview.href.startsWith('/community') ? c(preview.href) : m(preview.href);
  const Icon = ICON[preview.kind];
  const body = (
    <>
      {preview.image && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={preview.image} alt="" loading="lazy" className="aspect-[1.91/1] w-full border-b border-line/60 object-cover" />
      )}
      <span className="flex items-start gap-3 px-4 py-3">
        {!preview.image && (
          <span className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${TINT[preview.kind]}`}><Icon className="h-5 w-5" /></span>
        )}
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[11.5px] font-semibold uppercase tracking-wide text-muted">lenote.dev · {preview.label}</span>
          <span className="mt-0.5 line-clamp-2 text-[15.5px] font-semibold leading-snug text-ink group-hover:text-primary">{preview.title}</span>
          {preview.description && <span className="mt-1 line-clamp-2 text-[13.5px] leading-relaxed text-muted">{preview.description}</span>}
          {preview.meta && <span className="mt-1.5 block truncate text-[12.5px] text-muted/90">{preview.meta}</span>}
        </span>
      </span>
    </>
  );
  const box = 'group relative mt-3 block overflow-hidden rounded-2xl border border-line/80 bg-ink/[0.015] transition hover:border-primary/30 hover:bg-primary/[0.03] dark:bg-white/[0.03]';
  // In the composer: shown as it will look, not followed (that would leave the post being written).
  if (still) return <div className={box}>{body}</div>;
  return <Link href={href} className={box}>{body}</Link>;
}
