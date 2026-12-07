'use client';

import React from 'react';
import Link from 'next/link';
import { Heart } from 'lucide-react';

interface Term {
  id: string;
  term: string;
  slug: string;
  shortDef: string;
  topic?: {
    id: string;
    label: string;
    color: string | null;
  } | null;
  _count?: { likes: number };
}

interface GlossaryTermCardProps {
  term: Term;
  index: number;
  currentSearch?: string;
  currentLetter?: string;
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function HighlightText({ text, query }: { text: string; query: string }) {
  if (!query.trim()) return <>{text}</>;
  const parts = text.split(new RegExp(`(${escapeRe(query)})`, 'gi'));
  return (
    <>
      {parts.map((part, i) =>
        part.toLowerCase() === query.toLowerCase()
          ? <mark key={i} className="bg-transparent font-semibold text-primary">{part}</mark>
          : <span key={i}>{part}</span>
      )}
    </>
  );
}

/** Glossary term as a glass card, matching the /authors cards. */
function GlossaryTermCard({ term, currentSearch = '', currentLetter }: GlossaryTermCardProps) {
  const query = new URLSearchParams();
  if (currentSearch) query.set('search', currentSearch);
  if (currentLetter) query.set('letter', currentLetter);
  const qs = query.toString();
  const href = `/glossary/${term.slug}${qs ? `?${qs}` : ''}`;
  const color = term.topic?.color ?? '#64748b';

  return (
    <li className="ui-glass-card ui-author-card rounded-3xl">
      <Link href={href} className="absolute inset-0 z-[1] rounded-[inherit]" aria-label={term.term} />
      <h2 className="truncate text-[17px] font-semibold leading-tight tracking-tight text-ink transition-colors">
        <HighlightText text={term.term} query={currentSearch} />
      </h2>
      <p className="mt-2 min-h-[4.125rem] text-[15px] leading-snug text-muted line-clamp-3">
        <HighlightText text={term.shortDef} query={currentSearch} />
      </p>
      {(term.topic || !!term._count?.likes) && (
        <p className="mt-auto flex items-center justify-between gap-3 pt-4">
          {term.topic ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-ink/[0.05] px-2.5 py-0.5 text-xs text-ink/75 dark:bg-white/[0.08]">
              <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: color }} />
              {term.topic.label}
            </span>
          ) : <span />}
          {!!term._count?.likes && (
            <span className="inline-flex items-center gap-1 text-xs tabular-nums text-muted" title="Lượt thích"><Heart size={12} />{term._count.likes}</span>
          )}
        </p>
      )}
    </li>
  );
}

export default React.memo(GlossaryTermCard);
