'use client';

import Link from 'next/link';

type TagItem = {
  id: string;
  name: string;
  slug: string;
  count: number;
};

export default function TagList({ tags }: { tags: TagItem[] }) {
  if (tags.length === 0) return null;

  return (
    <div className="w-full">
      <div className="flex items-center gap-2 mb-4 px-2">
        <h3 className="font-display text-[17px] font-semibold tracking-tight text-zinc-900 dark:text-white">Thẻ phổ biến</h3>
      </div>
      <div className="flex flex-wrap gap-2 px-1">
        {tags.map((tag) => (
          <Link
            key={tag.id}
            href={`/search?tag=${encodeURIComponent(tag.slug)}`}
            className="px-3 py-1.5 rounded-full bg-panel text-ink text-[13px] hover:text-primary transition-colors flex items-center gap-1.5 group"
          >
                        {tag.name}
            <span className="text-[11px] text-muted">
              {tag.count}
            </span>
          </Link>
        ))}
      </div>
    </div>
  );
}
