'use client';

import React, { useState, useTransition, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { useSession } from 'next-auth/react';
import MemberStep1 from './MemberStep1';
import MemberStep2, { countWords } from './MemberStep2';
import MemberStep3 from './MemberStep3';
import { createMemberArticleAction, updateMemberArticleAction, submitMemberArticleAction } from '@/features/member/actions/write';
import type { TopicItem } from '@/features/admin/actions/topic';
import { Loader2, AlertCircle, ArrowLeft, Check, ChevronLeft, CloudOff, Cloud } from 'lucide-react';
import ArticleSeoSheet from './ArticleSeoSheet';
import { toast } from 'sonner';

interface EditData {
  id: string;
  title: string;
  slug: string;
  summary: string;
  overview: string;
  objectives: string;
  content: string;
  cover: string;
  coverPosition: string;
  thumbnail: string;
  thumbnailPosition: string;
  topicId: string;
  tags: string[];
  seriesId?: string | null;
  status?: string;
  rejectionReason?: string | null;
}

interface Props {
  topics: TopicItem[];
  editArticle?: EditData;
}

/** A topic anywhere in the tree (articles usually sit in a sub-topic). */
function findTopic(topics: TopicItem[], id: string): TopicItem | undefined {
  for (const t of topics) {
    if (t.id === id) return t;
    const inner = t.children?.length ? findTopic(t.children, id) : undefined;
    if (inner) return inner;
  }
  return undefined;
}

const STEPS = ['Thông tin', 'Nội dung', 'Gửi duyệt'] as const;

export default function MemberArticleStepper({ topics, editArticle }: Props) {
  const router = useRouter();
  const { data: session } = useSession();
  const [isPending, startTransition] = useTransition();
  const [step, setStep] = useState(1);
  const [seoOpen, setSeoOpen] = useState(false);
  const isAdmin = (session?.user as { role?: string } | undefined)?.role === 'ADMIN';
  const [error, setError] = useState<string | null>(null);

  // Autosave status
  const [savingStatus, setSavingStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  // Why the last autosave was refused, when the server said so.
  const [saveError, setSaveError] = useState<string | null>(null);
  // ⌘S asks for a save now instead of after the usual pause.
  const [saveNow, setSaveNow] = useState(0);
  // Changes not saved yet: warn before leaving the page.
  const dirtyRef = useRef(false);
  const firstRun = useRef(true);
  const [currentId, setCurrentId] = useState<string | undefined>(editArticle?.id);
  // Mirror currentId in a ref so the autosave effect can read the latest value
  // without re-running every time it changes (avoids a wasteful second save and
  // an extra Next.js router.refresh that resets scroll on step 1).
  const currentIdRef = useRef(currentId);
  useEffect(() => {
    currentIdRef.current = currentId;
  }, [currentId]);

  // Step 1 scroll container — captured before each autosave so we can restore
  // the scroll position after the server action triggers an automatic
  // route revalidation (which otherwise jolts the page back to the top).
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  const isEdit = !!editArticle;
  const firstSave = useRef(0);

  // Step 1: Info
  const [title, setTitle] = useState(editArticle?.title ?? '');
  const [slug, setSlug] = useState(editArticle?.slug ?? '');
  const [topicId, setTopicId] = useState(editArticle?.topicId ?? '');
  const [tags, setTags] = useState<string[]>(editArticle?.tags ?? []);
  const [seriesId, setSeriesId] = useState<string | null>(editArticle?.seriesId ?? null);
  const [summary, setSummary] = useState(editArticle?.summary ?? '');
  const [cover, setCover] = useState(editArticle?.cover ?? '');
  const [coverPosition, setCoverPosition] = useState(editArticle?.coverPosition ?? '50% 50%');
  const [thumbnail, setThumbnail] = useState(editArticle?.thumbnail ?? '');
  const [thumbnailPosition, setThumbnailPosition] = useState(editArticle?.thumbnailPosition ?? '50% 50%');

  // Step 2: Content
  const [content, setContent] = useState(editArticle?.content ?? '');
  const [overview, setOverview] = useState(editArticle?.overview ?? '');
  const [objectives, setObjectives] = useState(editArticle?.objectives ?? '');

  // Autosave logic
  useEffect(() => {
    // Only autosave if we have the minimum requirements (Title & Topic)
    if (firstRun.current) firstRun.current = false; else dirtyRef.current = true;
    if (!title || !topicId) return;

    const timer = setTimeout(async () => {
      // Snapshot scroll position before the server action — Next.js auto
      // revalidates the current route after a server action which can reset
      // scroll to the top of the step-1 scroll container.
      const scrollEl = scrollContainerRef.current;
      const savedScrollTop = scrollEl?.scrollTop ?? 0;

      setSavingStatus('saving');
      const readTime = Math.max(1, Math.ceil(countWords(content) / 200));

      const data = {
        title, slug, summary, overview, objectives,
        content, cover: cover || undefined, coverPosition,
        thumbnail: thumbnail || undefined, thumbnailPosition,
        topicId, tags, readTime, seriesId
      };
      dirtyRef.current = false;

      try {
        const id = currentIdRef.current;
        if (id) {
          // Update existing draft
          const result = await updateMemberArticleAction(id, data);
          if (!result.success) throw new Error(result.error);
          setSaveError(null);
        } else {
          // Create new draft
          const result = await createMemberArticleAction(data);
          if (!result.success) throw new Error(result.error);
          setSaveError(null);
          setCurrentId(result.id);
          // Update URL without reload to reflect the new ID
          window.history.replaceState(null, '', `/write/${result.id}`);
        }
        setSavingStatus('saved');
        setSavedAt(new Date());

        // Restore scroll across multiple frames to ensure it sticks during revalidation
        if (scrollEl && savedScrollTop > 0) {
          const restore = () => {
            if (scrollEl.scrollTop !== savedScrollTop) {
              scrollEl.scrollTop = savedScrollTop;
            }
          };
          requestAnimationFrame(restore);
          setTimeout(restore, 0);
          setTimeout(restore, 50); // Fallback for slower RSC patches
        }

      } catch (err) {
        console.error('Autosave error:', err);
        dirtyRef.current = true;
        setSaveError(err instanceof Error ? err.message : null);
        setSavingStatus('error');
      }
    }, saveNow && firstSave.current !== saveNow ? 0 : 2000);
    firstSave.current = saveNow;

    return () => clearTimeout(timer);
  }, [title, slug, topicId, content, summary, overview, objectives, tags, cover, thumbnail, seriesId, saveNow]);

  // ⌘S / Ctrl+S saves the draft right away; leaving with unsaved changes asks first.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') { e.preventDefault(); setSaveNow(n => n + 1); }
    };
    const onLeave = (e: BeforeUnloadEvent) => { if (dirtyRef.current) e.preventDefault(); };
    window.addEventListener('keydown', onKey);
    window.addEventListener('beforeunload', onLeave);
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('beforeunload', onLeave); };
  }, []);

  const handlePublish = () => {
    setError(null);
    const readTime = Math.max(1, Math.ceil(countWords(content) / 200));

    const data = {
      title,
      slug,
      summary,
      overview,
      objectives,
      content,
      cover: cover || undefined,
      coverPosition,
      thumbnail: thumbnail || undefined,
      thumbnailPosition,
      topicId,
      tags,
      readTime,
      seriesId,
    };

    startTransition(async () => {
      // 1. Save the final version first
      const saveResult = currentId
        ? await updateMemberArticleAction(currentId, { ...data })
        : await createMemberArticleAction(data);

      if (!saveResult.success) {
        setError(saveResult.error);
        setStep(3);
        return;
      }

      const finalId = currentId || saveResult.id;

      // 2. Submit for review
      const submitResult = await submitMemberArticleAction(finalId);

      if (submitResult.success) {
        toast.success('Đã gửi bài viết thành công! Admin sẽ kiểm duyệt sớm.', {
          description: 'Cảm ơn sự đóng góp tuyệt vời của bạn.',
        });
        router.push(`/profile/me?tab=drafts`);
        router.refresh();
      } else {
        setError(submitResult.error);
        setStep(3);
      }
    });
  };

  const handleSaveOnly = () => {
    setError(null);
    const readTime = Math.max(1, Math.ceil(countWords(content) / 200));

    const data = {
      title, slug, summary, overview, objectives, 
      content, cover: cover || undefined, coverPosition,
      thumbnail: thumbnail || undefined, thumbnailPosition,
      topicId, tags, readTime, seriesId,
    };

    startTransition(async () => {
      const result = currentId
        ? await updateMemberArticleAction(currentId, { ...data })
        : await createMemberArticleAction(data);

      if (result.success) {
        toast.success('Đã lưu bản nháp thành công');
        router.push(`/profile/me?tab=drafts`);
        router.refresh();
      } else {
        setError(result.error);
      }
    });
  };

  const topic = findTopic(topics, topicId);
  const canSave = !!title.trim() && !!topicId;
  const saveLabel =
    savingStatus === 'saving' ? 'Đang lưu…'
    : savingStatus === 'error' ? (saveError ? `Chưa lưu được: ${saveError}` : 'Chưa lưu được')
    : savedAt ? `Đã lưu ${savedAt.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}`
    : canSave ? (currentId ? 'Đã lưu' : 'Chưa lưu')
    : 'Nhập tiêu đề và chủ đề để tự lưu';
  const leave = () => {
    if (dirtyRef.current && !window.confirm('Có thay đổi chưa được lưu. Vẫn thoát?')) return;
    dirtyRef.current = false;
    router.back();
  };

  return (
    <div className="fixed inset-0 z-[300000] flex flex-col h-screen w-screen overflow-hidden bg-background-light dark:bg-background-dark">
      {/* Header: leave + save status, the steps, the actions. */}
      <header className="grid grid-cols-[minmax(0,1fr)_auto] md:grid-cols-[minmax(0,1fr)_auto_auto] lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 md:gap-4 px-4 md:px-6 h-16 bg-white/80 dark:bg-slate-950/80 backdrop-blur-xl border-b border-zinc-200 dark:border-white/5 shrink-0 z-50">
        <div className="flex min-w-0 items-center gap-3">
          <button type="button" onClick={leave} title="Thoát trình viết" aria-label="Thoát trình viết"
            className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-white/10 dark:hover:text-white transition-colors">
            <ArrowLeft className="h-[18px] w-[18px]" />
          </button>
          <div className="min-w-0">
            <h1 className="truncate text-sm font-semibold text-zinc-900 dark:text-white">
              {title.trim() || (currentId ? 'Chỉnh sửa bài viết' : 'Bài viết mới')}
            </h1>
            <p className={`flex items-center gap-1 text-xs ${savingStatus === 'error' ? 'text-rose-600' : 'text-zinc-500'}`} aria-live="polite"
              title={savingStatus === 'error' ? saveLabel : canSave ? 'Bản nháp tự lưu sau mỗi lần sửa. Nhấn ⌘S / Ctrl+S để lưu ngay.' : undefined}>
              {savingStatus === 'saving' ? <Loader2 className="h-3 w-3 animate-spin" />
                : savingStatus === 'error' ? <CloudOff className="h-3 w-3" />
                : savedAt ? <Check className="h-3 w-3 text-emerald-500" />
                : <Cloud className="h-3 w-3" />}
              <span className="shrink-0 md:hidden">Bước {step}/3 ·</span>
              <span className="truncate">{saveLabel}</span>
              {savingStatus === 'error' && (
                <button type="button" onClick={() => setSaveNow(n => n + 1)} className="ml-1 font-medium underline underline-offset-2">Thử lại</button>
              )}
            </p>
          </div>
        </div>

        {/* Steps: each one can be opened directly. */}
        <nav aria-label="Các bước" className="hidden md:flex items-center gap-1 rounded-full bg-zinc-100 p-1 dark:bg-white/5">
          {STEPS.map((label, i) => {
            const s = i + 1;
            return (
              <button key={s} type="button" onClick={() => setStep(s)} aria-current={step === s ? 'step' : undefined}
                className={`flex items-center gap-2 rounded-full px-3.5 py-1.5 text-[13px] font-medium transition-all ${
                  step === s ? 'bg-white text-zinc-900 shadow-sm dark:bg-slate-700 dark:text-white' : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-white'
                }`}>
                <span className={`grid h-5 w-5 place-items-center rounded-full text-[11px] font-semibold ${
                  step > s ? 'bg-emerald-500 text-white' : step === s ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-900' : 'bg-zinc-200 text-zinc-500 dark:bg-white/10'
                }`}>
                  {step > s ? <Check className="h-3 w-3" /> : s}
                </span>
                {label}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center justify-end gap-2">
          {/* SEO is set by admins only. The preview works right away; saving waits for the draft (autosave creates it). */}
          {isAdmin && <button
            type="button"
            onClick={() => setSeoOpen(true)}
            title="Tiêu đề, mô tả và ảnh chia sẻ cho Google và mạng xã hội"
            className={`${step === 3 ? 'hidden lg:inline-flex' : 'inline-flex'} h-9 shrink-0 items-center whitespace-nowrap rounded-full bg-primary/10 px-4 sm:px-5 text-[13px] font-semibold text-[color-mix(in_oklab,var(--color-primary)_80%,black)] transition-colors hover:bg-primary/15 dark:bg-primary/20 dark:text-[color-mix(in_oklab,var(--color-primary)_60%,white)] dark:hover:bg-primary/30`}
          >
            Sửa SEO
          </button>}

          {step > 1 && (
            <button type="button" onClick={() => setStep(prev => prev - 1)} aria-label="Quay lại bước trước"
              className="inline-flex h-9 items-center gap-1 rounded-full px-2.5 sm:px-3.5 text-[13px] font-medium text-zinc-600 transition-colors hover:bg-zinc-100 hover:text-zinc-900 dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-white">
              <ChevronLeft className="h-4 w-4 sm:hidden" /><span className="hidden sm:inline">Quay lại</span>
            </button>
          )}

          {step < 3 ? (
            <button type="button" onClick={() => setStep(prev => prev + 1)}
              className="h-9 rounded-full bg-zinc-900 px-5 text-[13px] font-semibold text-white transition-all hover:opacity-90 dark:bg-white dark:text-zinc-900">
              Tiếp theo
            </button>
          ) : (
            <>
              <button type="button" onClick={handleSaveOnly} disabled={isPending}
                className="h-9 whitespace-nowrap rounded-full border border-zinc-200 px-3 sm:px-4 text-[13px] font-medium text-zinc-700 transition-colors hover:bg-zinc-50 disabled:opacity-50 dark:border-white/10 dark:text-slate-200 dark:hover:bg-white/5">
                Lưu nháp
              </button>
              <button type="button" onClick={handlePublish} disabled={isPending}
                className="inline-flex h-9 items-center gap-2 whitespace-nowrap rounded-full bg-emerald-600 px-4 sm:px-5 text-[13px] font-semibold text-white shadow-lg shadow-emerald-500/15 transition-all hover:bg-emerald-700 disabled:opacity-60">
                {isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Gửi bài viết
              </button>
            </>
          )}
        </div>
      </header>

      {error && (
        <div className="px-6 py-3 bg-rose-50 dark:bg-rose-500/10 border-b border-rose-200 dark:border-rose-500/20 text-rose-600 dark:text-rose-400 text-xs font-bold text-center">
          {error}
        </div>
      )}

      {/* Main Content Area */}
      <div ref={scrollContainerRef} data-note-surface className={`relative flex-1 ${step !== 1 ? 'overflow-hidden' : 'overflow-y-auto scroll-smooth'}`}>
        <div className={`${step !== 1 ? 'w-full h-full flex flex-col' : 'max-w-4xl mx-auto py-12 px-4 md:px-12'}`}>
          {/* Rejection Feedback Banner - Only show in Step 1 */}
          {step === 1 && editArticle?.status === 'REJECTED' && editArticle?.rejectionReason && (
            <div className="mb-8 p-6 bg-rose-50 dark:bg-rose-500/5 border border-rose-100 dark:border-rose-500/10 rounded-3xl animate-in fade-in slide-in-from-top-4 duration-500">
              <div className="flex items-center gap-3 mb-3">
                <div className="p-2 bg-rose-500/10 rounded-xl">
                  <AlertCircle className="w-5 h-5 text-rose-500" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-rose-600 dark:text-rose-400">Phản hồi từ admin</h3>
                  <p className="text-xs text-rose-500/70">Sửa theo góp ý rồi gửi lại</p>
                </div>
              </div>
              <p className="text-sm font-semibold text-zinc-700 dark:text-slate-300 leading-relaxed bg-white/50 dark:bg-black/20 p-4 rounded-2xl border border-rose-100/50 dark:border-rose-500/5">
                “{editArticle.rejectionReason}”
              </p>
            </div>
          )}
          {step === 1 && (
            <MemberStep1 
              title={title} setTitle={setTitle}
              slug={slug} setSlug={setSlug}
              topicId={topicId} setTopicId={setTopicId}
              tags={tags} setTags={setTags}
              seriesId={seriesId} setSeriesId={setSeriesId}
              summary={summary} setSummary={setSummary}
              overview={overview} setOverview={setOverview}
              objectives={objectives} setObjectives={setObjectives}
              cover={cover} setCover={setCover}
              coverPosition={coverPosition} setCoverPosition={setCoverPosition}
              thumbnail={thumbnail} setThumbnail={setThumbnail}
              thumbnailPosition={thumbnailPosition} setThumbnailPosition={setThumbnailPosition}
              topics={topics}
              onNext={() => setStep(2)}
            />
          )}

          {step === 2 && (
            <MemberStep2 
              title={title}
              content={content} setContent={setContent}
              overview={overview}
              objectives={objectives}
              summary={summary || undefined}
              topic={topic}
              tags={tags}
              cover={cover}
              coverPosition={coverPosition}
              thumbnail={thumbnail}
              thumbnailPosition={thumbnailPosition}
              author={session?.user ? {
                name: session.user.name ?? 'Tác giả',
                image: session.user.image ?? undefined
              } : undefined}
              onBack={() => setStep(1)}
              onNext={() => setStep(3)}
            />
          )}

          {step === 3 && (
            <MemberStep3 
              data={{ 
                title, 
                content,
                overview,
                objectives,
                topic,
                tags, 
                summary, 
                cover, 
                coverPosition,
                thumbnail,
                author: session?.user ? {
                  name: session.user.name ?? 'Tác giả',
                  image: session.user.image ?? undefined
                } : undefined,
                wordCount: countWords(content)
              }}
              onBack={() => setStep(2)}
              onPublish={handlePublish}
              isPending={isPending}
            />
          )}
        </div>
      </div>

      {isAdmin && (
        <ArticleSeoSheet
          open={seoOpen}
          onClose={() => setSeoOpen(false)}
          articleId={currentId}
          article={{ title, slug, summary, content, tags, cover, thumbnail }}
        />
      )}

    </div>
  );
}
