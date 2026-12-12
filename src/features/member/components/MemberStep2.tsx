'use client';

import React, { useState } from 'react';
import { Eye, Columns, Edit3, Type, Hash } from 'lucide-react';
import ArticleHero from '@/features/member/components/ArticleHero';
import SeriesBanner, { type SeriesContext } from '@/features/member/components/SeriesBanner';
import ArticleContent from '@/features/member/components/ArticleContent';
import type { TopicItem } from '@/features/admin/actions/topic';
import type { ArticleFull } from '@/features/articles/actions/article';
import { uploadImage } from '@/lib/compress-image';
import { uploadVideo } from '@/lib/upload-video';
import dynamic from 'next/dynamic';
import MarkdownEditor from '@/components/shared/editor/MarkdownEditor';

// The visual editor (Tiptap) is only loaded when a writer picks it.
const VisualEditor = dynamic(() => import('@/components/shared/editor/visual/VisualEditor'), {
  ssr: false,
  loading: () => <div className="flex-1 animate-pulse bg-zinc-50 dark:bg-white/[0.02]" aria-busy="true" />,
});

/** How the article is written: in a word-processor style editor, or in Markdown. Remembered per browser. */
type EditKind = 'visual' | 'markdown';
const KIND_KEY = 'lenote:writer-kind';

type ViewMode = 'editor' | 'split' | 'preview';

const MODE_LABEL: Record<ViewMode, string> = { editor: 'Soạn thảo', split: 'Chia đôi', preview: 'Xem trước' };

/** Words in a Markdown text, without the syntax (links' URLs, images, code fences' markers). */
export function countWords(md: string) {
  const text = md
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/[#>*_`~\-|]+/g, ' ');
  return (text.match(/[\p{L}\p{N}]+/gu) ?? []).length;
}

interface Step2Props {
  title: string;
  content: string; setContent: (v: string) => void;
  overview: string;
  objectives: string;
  topic?: TopicItem;
  tags: string[];
  cover: string;
  coverPosition: string;
  thumbnail: string;
  thumbnailPosition: string;
  author?: { name: string; image?: string };
  /** The article's own summary (the hero's dek); falls back to the overview. */
  summary?: string;
  /** The series the article belongs to, shown as on the article page. */
  series?: SeriesContext | null;
  audience?: ArticleFull['audience'];
  onBack: () => void;
  onNext: () => void;
  /** Show only the rendered article, without the editor or the mode switch (the editor framed inside Claude). */
  previewOnly?: boolean;
}

export default function MemberStep2({
  title, content, setContent, overview, objectives, 
  topic, tags, cover, coverPosition, thumbnail, thumbnailPosition, author,
  summary, series, audience,
  onBack, onNext, previewOnly
}: Step2Props) {
  // Side by side needs room: small screens start with the editor alone.
  const [chosenMode, setViewMode] = useState<ViewMode>(() => (typeof window !== 'undefined' && window.innerWidth < 768 ? 'editor' : 'split'));
  const viewMode: ViewMode = previewOnly ? 'preview' : chosenMode;
  const [kind, setKindState] = useState<EditKind>(() => {
    if (typeof window === 'undefined') return 'markdown';
    try { return localStorage.getItem(KIND_KEY) === 'visual' ? 'visual' : 'markdown'; } catch { return 'markdown'; }
  });
  const setKind = (k: EditKind) => {
    setKindState(k);
    try { localStorage.setItem(KIND_KEY, k); } catch { /* private mode */ }
    // The visual editor already looks like the article: give it the whole width.
    if (k === 'visual' && chosenMode === 'split') setViewMode('editor');
  };

  const toEmbedUrl = (url: string): string | null => {
    const yt = url.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/)([a-zA-Z0-9_-]{11})/);
    if (yt) return `https://www.youtube.com/embed/${yt[1]}`;
    const vi = url.match(/vimeo\.com\/(\d+)/);
    if (vi) return `https://player.vimeo.com/video/${vi[1]}`;
    return null;
  };

  const words = countWords(content);
  const readTime = Math.max(1, Math.ceil(words / 200));

  const mockArticle: ArticleFull = {
    id: 'preview',
    title: title || 'Tiêu đề bài viết',
    slug: 'preview',
    summary: summary ?? overview,
    content: content,
    overview: overview,
    objectives: objectives,
    thumbnail: thumbnail || null,
    thumbnailPosition: thumbnailPosition || '50% 50%',
    cover: cover || null,
    coverPosition: coverPosition || '50% 50%',
    topic: topic ? {
      id: topic.id,
      slug: topic.slug,
      label: topic.label,
      emoji: topic.emoji,
      color: topic.color,
      parentId: topic.parentId,
    } : {
      id: 'mock',
      slug: 'mock',
      label: 'Chủ đề',
      emoji: null,
      color: '#64748b',
      parentId: null
    },
    audience: audience ?? 'PUBLIC',
    badges: [],
    readTime,
    viewCount: 0,
    publishedAt: new Date(),
    updatedAt: new Date(),
    seriesId: series?.series.id ?? null,
    authorId: 'preview-author',
    author: {
      id: 'preview-author',
      name: author?.name || 'Tác giả',
      image: author?.image || null,
      username: null,
    },
    tags: tags.map(t => ({ tag: { name: t, slug: t } })),
    resources: [],
    _count: { likes: 0, comments: 0, bookmarks: 0 },
    isLiked: false,
    isBookmarked: false,
  };

  // How to write and what to show, in one pill floating over the top of the editor.
  const switcher = !previewOnly && (
    <div className="absolute left-1/2 top-3 z-30 flex max-w-[calc(100%-1.5rem)] -translate-x-1/2 items-center gap-1 rounded-full bg-zinc-900 p-1 text-white shadow-xl shadow-zinc-900/20 ring-1 ring-black/5 dark:bg-zinc-800 dark:ring-white/10">
      <div className="flex items-center" role="group" aria-label="Cách soạn">
        {([['visual', 'Dễ dùng', 'Soạn như Word: bấm nút để định dạng, không cần biết Markdown', Type], ['markdown', 'Markdown', 'Gõ Markdown, có xem trước bên cạnh', Hash]] as const).map(([k, label, hint, Icon]) => (
          <button key={k} type="button" onClick={() => setKind(k)} aria-pressed={kind === k} title={hint}
            className={`flex h-7 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3 text-xs font-medium transition-all ${
              kind === k ? 'bg-white text-zinc-900 shadow-sm' : 'text-zinc-400 hover:text-white'
            }`}>
            <Icon className="h-3.5 w-3.5" /> {label}
          </button>
        ))}
      </div>
      <span className="mx-0.5 h-4 w-px bg-white/15" />
      <div className="flex items-center" role="group" aria-label="Kiểu hiển thị">
        {(['editor', 'split', 'preview'] as ViewMode[]).map(mode => {
          const Icon = mode === 'editor' ? Edit3 : mode === 'split' ? Columns : Eye;
          return (
            <button type="button" key={mode} onClick={() => setViewMode(mode)} aria-pressed={viewMode === mode}
              title={MODE_LABEL[mode]} aria-label={MODE_LABEL[mode]}
              className={`grid h-7 w-8 place-items-center rounded-full transition-all ${
                viewMode === mode ? 'bg-white/15 text-white' : 'text-zinc-400 hover:bg-white/10 hover:text-white'
              }`}>
              <Icon className="h-3.5 w-3.5" />
            </button>
          );
        })}
      </div>
      <span className="hidden whitespace-nowrap pl-1 pr-2.5 text-[11px] tabular-nums text-zinc-400 md:inline" aria-live="polite">
        {words.toLocaleString('vi-VN')} từ · {readTime} phút
      </span>
    </div>
  );

  return (
    <div className="flex-1 flex flex-col overflow-hidden bg-white dark:bg-slate-950 h-full">
      
      <div className="relative flex flex-1 overflow-hidden">
        {viewMode === 'preview' && switcher}

        {(viewMode === 'editor' || viewMode === 'split') && (
          <div className={`relative flex flex-col overflow-hidden ${viewMode === 'split' ? 'w-1/2 border-r border-zinc-300 dark:border-white/5' : 'flex-1'}`}>
            
            {switcher}
            {kind === 'visual' ? (
              <VisualEditor
                value={content}
                onChange={setContent}
                uploadImage={file => uploadImage(file, 1200, 900)}
                toEmbedUrl={toEmbedUrl}
                uploadVideo={uploadVideo}
                className="flex-1"
              />
            ) : (
              <MarkdownEditor
                value={content}
                onChange={setContent}
                uploadImage={file => uploadImage(file, 1200, 900)}
                toEmbedUrl={toEmbedUrl}
                uploadVideo={uploadVideo}
                centered={viewMode === 'editor'}
                className="flex-1"
              />
            )}
          </div>
        )}
        {(viewMode === 'preview' || viewMode === 'split') && (
          <div className={`flex-1 overflow-y-auto bg-white dark:bg-canvas scrollbar-thin scrollbar-thumb-zinc-200 dark:scrollbar-thumb-white/10 ${viewMode === 'split' ? 'w-1/2' : ''}`}>
              <div className="max-w-[1400px] mx-auto px-6 py-12 md:py-20">
                <main className="max-w-4xl mx-auto">
                   <ArticleHero article={mockArticle} />
                   {series && <SeriesBanner ctx={series} />}
                   <div className="mt-12">
                      <ArticleContent
                        articleId="preview"
                        content={content}
                        overview={overview}
                        objectives={objectives}
                        likeCount={0}
                        commentCount={0}
                        isLiked={false}
                        isBookmarked={false}
                        isPreview={true}
                        audience={audience ?? 'PUBLIC'}
                      />
                   </div>
                </main>
             </div>
          </div>
        )}
      </div>
    </div>
  );
}
