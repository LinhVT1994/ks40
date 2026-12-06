'use client';

import { useRouter } from 'next/navigation';

/** A project filter that applies as soon as it changes (the rest of the page is plain links and forms). */
export default function ProjectPicker({ value, options, hrefFor }: { value: string; options: { id: string; name: string }[]; hrefFor: Record<string, string> }) {
  const router = useRouter();
  return (
    <select value={value} onChange={e => router.push(hrefFor[e.target.value] ?? hrefFor[''])} aria-label="Lọc theo dự án"
      className="h-9 max-w-[16rem] rounded-full border border-line bg-white/70 px-3 pr-8 text-sm dark:bg-white/5">
      <option value="">Mọi dự án</option>
      {options.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}
    </select>
  );
}
