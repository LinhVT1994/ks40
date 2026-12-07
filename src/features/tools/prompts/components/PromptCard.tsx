import Link from 'next/link';
import { Copy, Heart } from 'lucide-react';
import Avatar from '@/components/shared/Avatar';
import type { PromptSummary } from '../server/queries';

/** A prompt as a glass card, like the glossary cards. hideAuthor leaves out who contributed it, e.g. on that member's own profile. */
export default function PromptCard({ prompt, hideAuthor = false }: { prompt: PromptSummary; hideAuthor?: boolean }) {
  const color = prompt.topic?.color ?? '#64748b';
  const author = hideAuthor ? null : prompt.author;
  return (
    <li className="ui-glass-card ui-author-card rounded-3xl">
      <Link href={`/tools/prompts/${prompt.slug}`} className="absolute inset-0 z-[1] rounded-[inherit]" aria-label={prompt.title} />
      {(prompt.task || prompt.topic) && (
        <p className="mb-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
          {prompt.task && <span className="font-medium uppercase tracking-wider text-primary">{prompt.task.label}</span>}
          {prompt.task && prompt.topic && <span className="text-muted/50">·</span>}
          {prompt.topic && (
            <span className="inline-flex items-center gap-1.5 text-ink/70">
              <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: color }} />
              {prompt.topic.label}
            </span>
          )}
        </p>
      )}
      <h2 className="line-clamp-2 text-[17px] font-semibold leading-tight tracking-tight text-ink">{prompt.title}</h2>
      <p className="mt-2 text-[15px] leading-snug text-muted line-clamp-3">{prompt.description}</p>
      {prompt.tags.length > 0 && (
        <p className="mt-3 flex flex-wrap gap-x-2 gap-y-0.5 text-xs text-muted">
          {prompt.tags.slice(0, 4).map(({ tag }) => (
            <Link key={tag.slug} href={`/tools/prompts?tag=${tag.slug}`} className="relative z-[2] hover:text-primary">#{tag.name}</Link>
          ))}
        </p>
      )}
      <div className="min-h-4 flex-1" />
      <div className="flex items-center justify-between gap-3 border-t border-line/60 pt-3.5">
        {author ? (
          <Link href={`/@${author.username ?? author.id}`} className="relative z-[2] flex min-w-0 items-center gap-2 text-xs text-muted hover:text-primary"
            title={`Đóng góp bởi ${author.name ?? ''}`}>
            <Avatar src={author.image} name={author.name} size={22} />
            <span className="truncate font-medium">{author.name}</span>
          </Link>
        ) : <span />}
        <span className="flex shrink-0 items-center gap-3 text-xs text-muted tabular-nums">
          {prompt._count.likes > 0 && <span className="inline-flex items-center gap-1" title="Lượt thích"><Heart size={12} />{prompt._count.likes}</span>}
          {prompt.copyCount > 0 && <span className="inline-flex items-center gap-1" title="Lượt copy"><Copy size={12} />{prompt.copyCount}</span>}
        </span>
      </div>
    </li>
  );
}
