import Link from 'next/link';
import { ArticleStatus } from '@prisma/client';
import { Clapperboard, ExternalLink, Eye, FileText, Pencil, Upload, Youtube } from 'lucide-react';
import { shortPoster } from '../media';

type Row = {
  id: string;
  youtubeId: string | null;
  videoUrl: string | null;
  posterUrl: string | null;
  title: string;
  status: ArticleStatus;
  viewCount: number;
  createdAt: Date;
  publishedAt: Date | null;
  article: { id: string; title: string; slug: string } | null;
  topic: { label: string; color: string | null } | null;
  author?: { id: string; name: string | null };
};

const BADGE: Record<ArticleStatus, [string, string]> = {
  PUBLISHED: ['Đã đăng', 'bg-emerald-500 text-white'],
  PENDING: ['Chờ duyệt', 'bg-amber-400 text-amber-950'],
  REJECTED: ['Chưa duyệt', 'bg-rose-500 text-white'],
  DRAFT: ['Nháp', 'bg-zinc-900/70 text-white'],
  SCHEDULED: ['Hẹn giờ', 'bg-sky-500 text-white'],
};

/**
 * Shorts as cards with their still image: every short in Studio (`/admin/shorts`, with who posted it), or a writer's
 * own (`/write/shorts`).
 */
export default function ShortsAdminList({ shorts, editBase = '/admin/shorts', showAuthor = false, emptyHint }: {
  shorts: Row[]; editBase?: string; showAuthor?: boolean; emptyHint?: string;
}) {
  if (!shorts.length) {
    return (
      <div className="ui-admin-card grid place-items-center px-6 py-16 text-center">
        <Clapperboard className="mb-3 h-10 w-10 text-zinc-300 dark:text-zinc-600" />
        <p className="font-medium text-zinc-700 dark:text-slate-200">Chưa có Short nào</p>
        <p className="mt-1 max-w-sm text-sm text-zinc-500">{emptyHint ?? 'Bấm “Thêm Short”, rồi tải video lên hoặc dán link YouTube.'}</p>
      </div>
    );
  }
  return (
    <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
      {shorts.map(s => {
        const poster = shortPoster(s);
        return (
        <li key={s.id} className="ui-admin-card group overflow-hidden">
          <Link href={`${editBase}/${s.id}${editBase === '/admin/shorts' ? '/edit' : ''}`} className="relative block aspect-[9/16] bg-zinc-900">
            {poster
              // eslint-disable-next-line @next/next/no-img-element
              ? <img src={poster} alt="" loading="lazy" className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]" />
              : <span className="grid h-full place-items-center"><Clapperboard className="h-8 w-8 text-zinc-600" /></span>}
            <span className={`absolute left-2 top-2 rounded-full px-2 py-0.5 text-[11px] font-semibold ${BADGE[s.status][1]}`}>
              {BADGE[s.status][0]}
            </span>
            <span className="absolute inset-x-0 bottom-0 flex items-center gap-1 bg-gradient-to-t from-black/80 to-transparent p-2 pt-8 text-xs text-white">
              <Eye className="h-3.5 w-3.5" /> {s.viewCount.toLocaleString('vi-VN')}
              <span className="ml-auto inline-flex items-center gap-1 text-white/70" title={s.videoUrl ? 'Video tải lên Lenote' : 'Video trên YouTube'}>
                {s.videoUrl ? <Upload className="h-3.5 w-3.5" /> : <Youtube className="h-3.5 w-3.5" />}
              </span>
            </span>
            <span className="absolute right-2 top-2 grid h-7 w-7 place-items-center rounded-full bg-white/90 text-zinc-800 opacity-0 transition-opacity group-hover:opacity-100 [@media(hover:none)]:opacity-100">
              <Pencil className="h-3.5 w-3.5" />
            </span>
          </Link>
          <div className="space-y-1.5 p-3">
            <p className="line-clamp-2 text-sm font-semibold leading-snug text-zinc-800 dark:text-slate-100">{s.title}</p>
            {showAuthor && s.author && <p className="truncate text-xs text-zinc-500">bởi {s.author.name ?? 'Tác giả'}</p>}
            {s.article && (
              <p className="flex items-center gap-1 truncate text-xs text-zinc-500"><FileText className="h-3 w-3 shrink-0" /> <span className="truncate">{s.article.title}</span></p>
            )}
            <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-400">
              <span className="truncate">{s.topic?.label ?? 'Không chủ đề'}</span>
              {s.status === ArticleStatus.PUBLISHED && (
                <a href={`/shorts/${s.id}`} target="_blank" rel="noreferrer" className="inline-flex shrink-0 items-center gap-0.5 hover:text-primary">
                  Xem <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>
          </div>
        </li>
        );
      })}
    </ul>
  );
}
