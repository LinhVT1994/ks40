'use client';

import { Clock, UserPlus, UserCheck, Heart, Bookmark, Share2 } from 'lucide-react';
import Link from 'next/link';
import Image from 'next/image';
import Avatar from '@/components/shared/Avatar';
import type { ArticleFull } from '@/features/articles/actions/article';
import { useInteractionOptional } from '@/features/articles/context/ArticleInteractionContext';
import ShareMenu from '@/components/shared/ShareMenu';


export default function ArticleHero({ article }: { article: ArticleFull }) {
  const interaction = useInteractionOptional();

  const date = article.publishedAt
    ? new Intl.DateTimeFormat('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(article.publishedAt))
    : '';

  return (
    <div className="w-full relative overflow-visible mb-8 group/hero">
      <div className="flex flex-col gap-10">
        {article.cover && (
          <div className="w-full aspect-video rounded-sm overflow-hidden relative group/cover animate-in fade-in duration-500">
            <Image
              src={article.cover}
              alt={article.title}
              fill
              priority
              sizes="(max-width: 768px) 100vw, (max-width: 1280px) 80vw, 820px"
              className="object-cover"
              style={{ objectPosition: article.coverPosition ?? '50% 50%' }}
            />
          </div>
        )}

        <div className="ui-reader-heading w-full max-w-[720px] xl:max-w-[600px] 2xl:max-w-[720px] mx-auto flex flex-col gap-6">
          <Link href={`/topic/${article.topic.slug}`} className="ui-kicker w-fit hover:underline underline-offset-4">
            {article.topic.label}
          </Link>

          <h1 className="-mt-2 text-[2.5rem] sm:text-5xl lg:text-[3.5rem] font-medium text-zinc-900 dark:text-slate-100 font-display leading-[1.05] tracking-[-0.03em] text-left animate-in fade-in slide-in-from-bottom-2 duration-500">
            {article.title}
          </h1>

          {article.summary && <p className="ui-dek -mt-1 text-xl sm:text-[1.375rem] leading-normal">{article.summary}</p>}

          <div className="flex flex-wrap items-center justify-between gap-4 border-y border-zinc-200 py-4 dark:border-white/10 animate-in fade-in duration-500 delay-75">
            <Link href={`/@${article.author.username || article.authorId}`} className="flex min-w-0 items-center gap-3 group/author">
              <Avatar src={article.author.image} name={article.author.name} size={38} />
              <span className="min-w-0">
                <span className="block text-sm text-zinc-500 dark:text-slate-400">Bài viết của <strong className="font-semibold text-zinc-900 dark:text-slate-100 group-hover/author:text-primary transition-colors">{article.author.name}</strong></span>
                <span className="ui-byline mt-0.5">
                  {date && <span>{date}</span>}
                  <span className="inline-flex items-center gap-1"><Clock className="w-3 h-3" />{article.readTime} phút đọc</span>
                </span>
              </span>
            </Link>

            {interaction?.author?.id && (
              <button
                onClick={interaction.handleFollow}
                disabled={interaction.followPending}
                className={`group/follow inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors border disabled:opacity-60 ${
                  interaction.isFollowing
                    ? 'text-zinc-500 border-zinc-300 dark:border-white/10 hover:text-red-500 hover:border-red-300'
                    : 'text-zinc-900 dark:text-white border-zinc-900 dark:border-white hover:bg-zinc-900 hover:text-white dark:hover:bg-white dark:hover:text-zinc-900'
                }`}
              >
                {interaction.isFollowing ? (
                  <>
                    <UserCheck className="w-3.5 h-3.5 group-hover/follow:hidden" />
                    <UserPlus className="w-3.5 h-3.5 hidden group-hover/follow:block rotate-45" />
                    <span className="group-hover/follow:hidden">Đang theo dõi</span>
                    <span className="hidden group-hover/follow:inline">Hủy theo dõi</span>
                  </>
                ) : (
                  <>
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>Theo dõi</span>
                  </>
                )}
              </button>
            )}
          </div>

          {/* Quick-action row — primary entry for Like/Bookmark/Share on mobile & tablet.
              Desktop already has FloatingInteractionHub, so hide there. */}
          {interaction && (
            <div className="xl:hidden flex items-center gap-2 pt-2">
              <button
                onClick={interaction.handleLike}
                disabled={interaction.likePending}
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-full text-[12px] font-bold transition-all border disabled:opacity-60 ${
                  interaction.liked
                    ? 'bg-rose-50 dark:bg-rose-500/10 text-rose-500 border-rose-500/20'
                    : 'bg-zinc-50 dark:bg-white/[0.03] text-zinc-500 border-transparent hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-500/10 hover:border-rose-500/20'
                }`}
              >
                <Heart className={`w-4 h-4 ${interaction.liked ? 'fill-current' : ''}`} />
                <span className="tabular-nums">{interaction.likes}</span>
              </button>

              <button
                onClick={interaction.handleBookmark}
                disabled={interaction.bookmarkPending}
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-full text-[12px] font-bold transition-all border disabled:opacity-60 ${
                  interaction.bookmarked
                    ? 'bg-primary/10 text-primary border-primary/20'
                    : 'bg-zinc-50 dark:bg-white/[0.03] text-zinc-500 border-transparent hover:text-primary hover:bg-primary/10 hover:border-primary/20'
                }`}
              >
                <Bookmark className={`w-4 h-4 ${interaction.bookmarked ? 'fill-current' : ''}`} />
                <span>{interaction.bookmarked ? 'Đã lưu' : 'Lưu'}</span>
              </button>

              <ShareMenu
                align="left"
                trigger={
                  <span className="inline-flex items-center gap-2 px-4 py-2 rounded-full text-[12px] font-bold bg-zinc-50 dark:bg-white/[0.03] text-zinc-500 border border-transparent hover:text-primary hover:bg-primary/10 hover:border-primary/20 transition-all">
                    <Share2 className="w-4 h-4" />
                    <span>Chia sẻ</span>
                  </span>
                }
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
