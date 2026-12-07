'use client';

import { useEffect, useState, useTransition } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { CheckCircle2, ChevronLeft, ChevronRight, CircleHelp, Download, EyeOff, Heart, Link2, Loader2, MessageCircle, MoreHorizontal, Share2, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import Avatar from '@/components/shared/Avatar';
import AiAvatar from './AiAvatar';
import { identifyAi } from '../lib/ai-clients';
import FeedMarkdown from './FeedMarkdown';
import FeedComments from './FeedComments';
import LinkCard from './LinkCard';
import PollCard from './PollCard';
import { withoutTrailingLink } from '../lib/links';
import { useCommunityLinks } from './CommunityHost';
import type { FeedCommentView, FeedPostView } from '../server/community';
import {
  deletePostAction, hidePostAction, listFeedCommentsAction, setAnswerAction, toggleFeedLikeAction,
} from '../actions/community';

/**
 * A post on the feed: who wrote it (and whether their AI did), the Markdown, images, likes and its comments, opened in
 * place. A question shows whether it is solved, and its chosen answer pinned under the text; its asker picks the answer
 * from the comments. A picture opens the studio: the pictures large on a dark stage, the post and its comments beside them.
 */

export function timeAgo(iso: string) {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return 'vừa xong';
  if (s < 3600) return `${Math.floor(s / 60)} phút`;
  if (s < 86400) return `${Math.floor(s / 3600)} giờ`;
  if (s < 86400 * 7) return `${Math.floor(s / 86400)} ngày`;
  return new Date(iso).toLocaleDateString('vi-VN');
}

const profile = (a: { id: string; username: string | null }) => `/@${a.username ?? a.id}`;

export function AiBadge({ client }: { client: string | null }) {
  const ai = identifyAi(client);
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-line bg-white/80 py-0.5 pl-0.5 pr-2 text-[11px] font-semibold text-ink/75 dark:bg-white/[0.06]"
      title={`Do ${ai.label} viết thay thành viên, đăng qua Lenote MCP`}>
      <AiAvatar client={client} size={16} />qua {ai.label}
    </span>
  );
}

export default function FeedPostCard({ post, signedIn, isAdmin = false, showSpace = true, defaultOpen = false, initialComments = null, onRemoved }: {
  post: FeedPostView; signedIn: boolean; isAdmin?: boolean; showSpace?: boolean; defaultOpen?: boolean;
  /** The comments, read on the server (the post's own page): in its HTML from the start, for readers and search engines. */
  initialComments?: FeedCommentView[] | null;
  onRemoved?: (id: string) => void;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [liked, setLiked] = useState(post.liked);
  const [likes, setLikes] = useState(post.likes);
  const [count, setCount] = useState(post.comments);
  const [hidden, setHidden] = useState(post.hidden);
  const [open, setOpen] = useState(defaultOpen);
  const [comments, setComments] = useState<FeedCommentView[] | null>(initialComments);
  const [menu, setMenu] = useState(false);
  const [answer, setAnswer] = useState(post.answer);
  // The studio: which picture is shown, or null when it is closed.
  const [studio, setStudio] = useState<number | null>(null);
  // Thả tim: a big heart over the studio's picture (its key restarts the animation), and the like button's bounce.
  const [burst, setBurst] = useState(0);
  const [bounce, setBounce] = useState(0);
  const [, start] = useTransition();
  const { c, m } = useCommunityLinks();
  const url = c(`/community/post/${post.id}`);
  // A Lenote link at the very end of the post is shown by its card alone, as a social feed does.
  const preview = post.preview;
  const content = withoutTrailingLink(post.content, preview?.href);

  const needLogin = () => router.push(`/login?callbackUrl=${encodeURIComponent(pathname)}`);

  const like = () => {
    if (!signedIn) return needLogin();
    if (!liked) setBounce(n => n + 1);
    setLiked(!liked); setLikes(likes + (liked ? -1 : 1));
    start(async () => {
      const r = await toggleFeedLikeAction(post.id);
      if (r.ok) { setLiked(r.liked); setLikes(r.count); } else { setLiked(liked); setLikes(likes); toast.error(r.error); }
    });
  };

  const openPost = (e: React.MouseEvent) => {
    if ((e.target as HTMLElement).closest('a, button, input, textarea, pre, code')) return;
    if (window.getSelection()?.toString()) return;
    if (e.metaKey || e.ctrlKey) { window.open(url, '_blank', 'noopener'); return; }
    router.push(url);
  };

  const loadComments = () => start(async () => setComments(await listFeedCommentsAction(post.id)));
  const toggleComments = () => {
    const next = !open;
    setOpen(next);
    if (next && comments === null) loadComments();
  };
  // Opened by default without comments from the server: fetch them once.
  const fetchOnOpen = defaultOpen && initialComments === null;
  useEffect(() => {
    if (fetchOnOpen) void listFeedCommentsAction(post.id).then(setComments);
  }, [fetchOnOpen, post.id]);

  const remove = () => start(async () => {
    setMenu(false);
    const r = await deletePostAction(post.id);
    if (!r.ok) { toast.error(r.error); return; }
    toast.success('Đã xoá bài.');
    onRemoved?.(post.id);
  });

  const hide = () => start(async () => {
    setMenu(false);
    const r = await hidePostAction(post.id, !hidden);
    if (r.ok) setHidden(!hidden); else toast.error(r.error);
  });

  // The asker picks (or takes back) the answer: shown at once, put back if the server says no.
  const choose = (c: FeedCommentView | null) => {
    const before = answer;
    setAnswer(c ? { id: c.id, content: c.content, viaAi: c.viaAi, aiClient: c.aiClient, author: c.author } : null);
    start(async () => {
      const r = await setAnswerAction(post.id, c?.id ?? null);
      if (!r.ok) { setAnswer(before); toast.error(r.error); return; }
      toast.success(c ? 'Đã chọn lời giải. Câu hỏi được đánh dấu là đã giải quyết.' : 'Đã bỏ chọn lời giải.');
    });
  };

  // "Xem trong thảo luận": open the comments and bring the answer into view.
  const showAnswer = () => {
    if (!open) toggleComments();
    const id = answer?.id;
    if (!id) return;
    let tries = 0;
    const find = () => {
      const el = document.getElementById(`comment-${id}`);
      if (el) { el.scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
      if (++tries < 20) setTimeout(find, 150);
    };
    find();
  };

  // Double-clicking the studio's picture drops a heart: it likes the post (never takes the like back).
  const heart = () => {
    if (!signedIn) return needLogin();
    setBurst(n => n + 1);
    if (!liked) like();
  };

  const openStudio = (i: number) => {
    setStudio(i);
    if (comments === null) loadComments();
  };
  const step = (d: number) => setStudio(i => (i === null ? i : (i + d + post.images.length) % post.images.length));

  // While the studio is open: Escape closes it, the arrow keys go through the pictures, the page behind stays still.
  useEffect(() => {
    if (studio === null) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA)$/.test(t.tagName))) return;
      if (e.key === 'Escape') setStudio(null);
      if (e.key === 'ArrowRight') step(1);
      if (e.key === 'ArrowLeft') step(-1);
    };
    document.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = overflow; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [studio === null]);

  const copyLink = async () => {
    setMenu(false);
    await navigator.clipboard.writeText(`${location.origin}${url}`).catch(() => {});
    toast.success('Đã copy link bài.');
  };

  // Someone joined the group: one line, not a post. Members wave back with a heart; its time opens it, to comment.
  if (post.event === 'JOINED') {
    return (
      <article className="flex items-center gap-3 rounded-3xl border border-line/60 bg-gradient-to-r from-emerald-500/[0.06] to-white/70 px-4 py-3 dark:to-white/[0.02]">
        <Link href={m(profile(post.author))} className="relative shrink-0">
          <Avatar src={post.author.image} name={post.author.name} size={38} />
          <span aria-hidden className="absolute -bottom-1 -right-1 text-[15px] leading-none">👋</span>
        </Link>
        <p className="min-w-0 flex-1 text-[14.5px] text-ink/85">
          <Link href={m(profile(post.author))} className="font-semibold text-ink hover:text-primary">{post.author.name ?? 'Một thành viên'}</Link>
          {' '}đã tham gia nhóm. Chào mừng!
          <Link href={url} className="ml-1.5 text-xs text-muted hover:text-primary"><time dateTime={post.createdAt} suppressHydrationWarning>{timeAgo(post.createdAt)}</time></Link>
        </p>
        <button type="button" onClick={like} aria-pressed={liked} title="Chào thành viên mới"
          className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-[13px] font-medium transition ${liked ? 'bg-rose-500/10 text-rose-600' : 'text-muted hover:bg-rose-500/10 hover:text-rose-600'}`}>
          <Heart key={bounce} className={`h-4 w-4 ${liked ? 'fill-current' : ''} ${bounce ? 'community-heart-bounce' : ''}`} />
          Chào{likes > 0 && <span className="tabular-nums">{likes}</span>}
        </button>
      </article>
    );
  }

  return (
    <article className={`relative rounded-3xl border bg-white/90 p-4 shadow-[0_1px_2px_rgb(15_23_42/0.04),0_12px_32px_-24px_rgb(15_23_42/0.18)] transition duration-200 hover:shadow-[0_1px_2px_rgb(15_23_42/0.05),0_22px_48px_-28px_rgb(15_23_42/0.3)] sm:p-6 dark:bg-white/[0.035] ${
      hidden ? 'border-dashed border-zinc-300 opacity-70 dark:border-white/15'
        : post.viaAi ? 'border-violet-200/80 bg-gradient-to-b from-violet-50/70 to-white/90 dark:border-violet-400/20 dark:from-violet-500/[0.06] dark:to-transparent' : 'border-line/70'}`}>
      <header className="flex items-start gap-3">
        <Link href={m(profile(post.author))} className="shrink-0">
          <Avatar src={post.author.image} name={post.author.name} size={44} />
        </Link>
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
            <Link href={m(profile(post.author))} className="text-[15px] font-semibold text-ink hover:text-primary">{post.author.name ?? 'Thành viên'}</Link>
            {post.viaAi && <AiBadge client={post.aiClient} />}
            {post.question && (answer ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/12 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-500/25 dark:text-emerald-300">
                <CheckCircle2 className="h-3 w-3" />Đã giải quyết
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/12 px-2 py-0.5 text-[11px] font-semibold text-amber-700 ring-1 ring-inset ring-amber-500/25 dark:text-amber-300">
                <CircleHelp className="h-3 w-3" />Câu hỏi
              </span>
            ))}
            {hidden && <span className="inline-flex items-center gap-1 rounded-full bg-zinc-500/10 px-2 py-0.5 text-[11px] font-medium text-zinc-500"><EyeOff className="h-3 w-3" />Đã ẩn</span>}
          </p>
          <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted">
            {showSpace && (
              <>
                <Link href={c(`/community/${post.space.slug}`)}
                  className="inline-flex items-center gap-1 rounded-full bg-ink/[0.04] px-2 py-0.5 font-medium text-ink/70 transition hover:bg-primary/10 hover:text-primary dark:bg-white/[0.06]">
                  <span aria-hidden>{post.space.icon ?? (post.space.kind === 'GROUP' ? '👥' : '#')}</span>{post.space.name}
                </Link>
              </>
            )}
            <Link href={url} className="hover:text-primary" title={new Date(post.createdAt).toLocaleString('vi-VN')}><time dateTime={post.createdAt} suppressHydrationWarning>{timeAgo(post.createdAt)}</time></Link>
          </p>
        </div>
        <div className="relative">
          <button type="button" onClick={() => setMenu(m => !m)} aria-label="Tuỳ chọn" aria-expanded={menu}
            className="rounded-full p-1.5 text-muted transition hover:bg-ink/[0.05] hover:text-ink dark:hover:bg-white/10"><MoreHorizontal className="h-4 w-4" /></button>
          {menu && (
            <>
              <button type="button" aria-hidden tabIndex={-1} className="fixed inset-0 z-10 cursor-default" onClick={() => setMenu(false)} />
              <div className="absolute right-0 z-20 mt-1 w-44 overflow-hidden rounded-2xl border border-line bg-white py-1 text-sm shadow-xl dark:bg-zinc-900">
                <button type="button" onClick={copyLink} className="flex w-full items-center gap-2 px-3.5 py-2 text-left hover:bg-ink/[0.04]"><Link2 className="h-4 w-4" />Copy link</button>
                {isAdmin && <button type="button" onClick={hide} className="flex w-full items-center gap-2 px-3.5 py-2 text-left hover:bg-ink/[0.04]"><EyeOff className="h-4 w-4" />{hidden ? 'Hiện lại' : 'Ẩn bài'}</button>}
                {post.canDelete && <button type="button" onClick={remove} className="flex w-full items-center gap-2 px-3.5 py-2 text-left text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10"><Trash2 className="h-4 w-4" />Xoá bài</button>}
              </div>
            </>
          )}
        </div>
      </header>

      {content && (
        // On the feed the words open the post's own page (its time link does too, for the keyboard); a link, a
        // hashtag, a code block or a selection inside them keeps its own click.
        <div onClick={defaultOpen ? undefined : openPost} className={`mt-3.5 text-[16px] ${defaultOpen ? '' : 'cursor-pointer'}`}><FeedMarkdown content={content} /></div>
      )}
      {preview && post.images.length === 0 && <LinkCard preview={preview} />}
      {post.poll && <PollCard postId={post.id} initial={post.poll} signedIn={signedIn} needLogin={needLogin} />}

      {post.images.length > 0 && (
        <div className={`mt-3 grid gap-1 overflow-hidden rounded-2xl ring-1 ring-line/60 ${post.images.length === 1 ? 'grid-cols-1' : 'grid-cols-2'}`}>
          {post.images.map((src, i) => (
            <button key={src} type="button" onClick={() => openStudio(i)} aria-label={`Xem ảnh ${i + 1}`}
              className={`relative block cursor-zoom-in overflow-hidden bg-ink/[0.04] ${post.images.length === 3 && i === 0 ? 'row-span-2' : ''}`}>
              {post.images.length === 1 ? (
                <>
                  {/* One picture is shown whole: a blurred copy fills the sides when it is narrower than the card. */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={src} alt="" aria-hidden className="absolute inset-0 h-full w-full scale-110 object-cover opacity-50 blur-2xl" />
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={src} alt={`Ảnh của ${post.author.name ?? 'thành viên'} trên kênh ${post.space.name}`} loading="lazy" className="relative mx-auto max-h-[540px] w-auto max-w-full object-contain" />
                </>
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={src} alt={`Ảnh ${i + 1} của ${post.author.name ?? 'thành viên'} trên kênh ${post.space.name}`} loading="lazy" className="aspect-square h-full w-full object-cover transition duration-300 hover:scale-[1.03]" />
              )}
            </button>
          ))}
        </div>
      )}

      {post.question && answer && (
        // The chosen answer, pinned under the question so readers need not dig through the thread.
        <section className="mt-4 rounded-2xl border border-emerald-500/30 bg-emerald-50/70 p-3.5 dark:bg-emerald-500/[0.07]" aria-label="Lời giải">
          <div className="flex flex-wrap items-center gap-2 text-[12.5px]">
            <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-300"><CheckCircle2 className="h-4 w-4" />Lời giải</span>
            <span className="text-muted">của</span>
            <Link href={m(profile(answer.author))} className="inline-flex items-center gap-1.5 font-semibold text-ink hover:text-primary">
              <Avatar src={answer.author.image} name={answer.author.name} size={18} />{answer.author.name ?? 'Thành viên'}
            </Link>
            {answer.viaAi && <AiBadge client={answer.aiClient} />}
          </div>
          <div className="mt-1.5 line-clamp-6 text-[14.5px] text-ink/90"><FeedMarkdown content={answer.content} /></div>
          <button type="button" onClick={showAnswer} className="mt-1.5 text-[12.5px] font-semibold text-emerald-700 hover:underline dark:text-emerald-300">
            Xem trong thảo luận ›
          </button>
        </section>
      )}
      {post.question && !answer && post.canAnswer && count > 0 && (
        <p className="mt-3 flex items-center gap-1.5 text-[12.5px] text-amber-700 dark:text-amber-300">
          <CircleHelp className="h-3.5 w-3.5" />Có câu trả lời đúng? Mở bình luận và bấm “Chọn làm lời giải”.
        </p>
      )}

      <footer className="mt-4 flex items-center gap-1 border-t border-line/60 pt-2 text-sm font-medium text-muted">
        <button type="button" onClick={like} aria-pressed={liked}
          className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 transition hover:bg-rose-500/10 hover:text-rose-600 ${liked ? 'text-rose-600' : ''}`}>
          <Heart key={bounce} className={`h-[18px] w-[18px] ${liked ? 'fill-current' : ''} ${bounce ? 'community-heart-bounce' : ''}`} />Thả tim{likes > 0 && <span className="tabular-nums">{likes}</span>}
        </button>
        <button type="button" onClick={toggleComments} aria-expanded={open}
          className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 transition hover:bg-primary/10 hover:text-primary ${open ? 'text-primary' : ''}`}>
          <MessageCircle className="h-[18px] w-[18px]" />Bình luận{count > 0 && <span className="tabular-nums">{count}</span>}
        </button>
        <button type="button" onClick={copyLink} className="ml-auto inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 transition hover:bg-ink/[0.05] hover:text-ink dark:hover:bg-white/10">
          <Share2 className="h-4 w-4" /><span className="hidden sm:inline">Chia sẻ</span>
        </button>
      </footer>

      {!open && post.lastComment && (
        <button type="button" onClick={toggleComments} className="mt-1 flex w-full items-center gap-2.5 rounded-2xl bg-ink/[0.03] px-3 py-2 text-left transition hover:bg-ink/[0.05] dark:bg-white/[0.04]">
          <Avatar src={post.lastComment.author.image} name={post.lastComment.author.name} size={22} />
          <span className="min-w-0 flex-1 truncate text-[13px] text-muted">
            <span className="font-semibold text-ink/80">{post.lastComment.author.name}</span> {post.lastComment.content}
          </span>
          {count > 1 && <span className="shrink-0 text-xs text-primary">+{count - 1}</span>}
        </button>
      )}

      {open && (comments === null ? (
        <p className="mt-2 flex items-center gap-2 border-t border-line/60 pt-3 text-sm text-muted"><Loader2 className="h-4 w-4 animate-spin" />Đang tải bình luận…</p>
      ) : (
        <FeedComments postId={post.id} comments={comments} hidden={hidden} signedIn={signedIn} postCanDelete={post.canDelete} needLogin={needLogin}
          answerId={answer?.id ?? null} onAnswer={post.question && post.canAnswer ? choose : undefined}
          onAdded={c => { setComments(cs => [...(cs ?? []), c]); setCount(n => n + 1); }}
          onRemoved={ids => {
            setComments(cs => cs?.filter(x => !ids.includes(x.id)) ?? null); setCount(n => Math.max(0, n - ids.length));
            if (answer && ids.includes(answer.id)) setAnswer(null);
          }} />
      ))}
      {studio !== null && createPortal(
        // The studio: the picture large on a dark stage (arrows, thumbnails), the post and its comments in a panel beside it.
        <div className="fixed inset-0 z-[400] flex flex-col bg-zinc-950 lg:flex-row" role="dialog" aria-modal="true" aria-label="Xem ảnh">
          <div className="relative flex min-h-0 flex-1 flex-col">
            <div className="absolute inset-x-0 top-0 z-10 flex items-center gap-2 p-3">
              <button type="button" onClick={() => setStudio(null)} aria-label="Đóng"
                className="grid h-10 w-10 place-items-center rounded-full bg-white/10 text-white backdrop-blur transition hover:bg-white/20"><X className="h-5 w-5" /></button>
              {post.images.length > 1 && <span className="rounded-full bg-black/40 px-3 py-1 text-[13px] font-medium tabular-nums text-white/90">{studio + 1} / {post.images.length}</span>}
              <a href={post.images[studio]} target="_blank" rel="noreferrer" download title="Mở ảnh gốc"
                className="ml-auto grid h-10 w-10 place-items-center rounded-full bg-white/10 text-white backdrop-blur transition hover:bg-white/20"><Download className="h-[18px] w-[18px]" /></a>
            </div>
            <div className="relative flex min-h-[45dvh] flex-1 items-center justify-center p-4 lg:p-10">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img key={post.images[studio]} src={post.images[studio]} alt="" onDoubleClick={heart} title="Bấm đúp để thả tim"
                className="max-h-full max-w-full select-none object-contain" />
              {burst > 0 && (
                <Heart key={burst} aria-hidden onAnimationEnd={() => setBurst(0)}
                  className="community-heart-burst pointer-events-none absolute h-28 w-28 fill-rose-500 text-rose-500 drop-shadow-[0_8px_30px_rgb(244_63_94/0.6)]" />
              )}
              {post.images.length > 1 && (
                <>
                  <button type="button" onClick={() => step(-1)} aria-label="Ảnh trước"
                    className="absolute left-3 top-1/2 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full bg-white/10 text-white backdrop-blur transition hover:bg-white/25"><ChevronLeft className="h-6 w-6" /></button>
                  <button type="button" onClick={() => step(1)} aria-label="Ảnh sau"
                    className="absolute right-3 top-1/2 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full bg-white/10 text-white backdrop-blur transition hover:bg-white/25"><ChevronRight className="h-6 w-6" /></button>
                </>
              )}
            </div>
            {post.images.length > 1 && (
              <div className="flex shrink-0 justify-center gap-2 pb-4">
                {post.images.map((src, i) => (
                  <button key={src} type="button" onClick={() => setStudio(i)} aria-label={`Ảnh ${i + 1}`} aria-current={i === studio}
                    className={`h-14 w-14 overflow-hidden rounded-xl ring-2 transition ${i === studio ? 'ring-white' : 'opacity-50 ring-transparent hover:opacity-90'}`}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={src} alt="" className="h-full w-full object-cover" />
                  </button>
                ))}
              </div>
            )}
          </div>

          <aside className="flex max-h-[55dvh] w-full shrink-0 flex-col overflow-y-auto bg-white lg:max-h-none lg:w-[400px] dark:bg-zinc-900">
            <div className="p-5">
              <div className="flex items-start gap-3">
                <Link href={m(profile(post.author))} className="shrink-0"><Avatar src={post.author.image} name={post.author.name} size={40} /></Link>
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2">
                    <Link href={m(profile(post.author))} className="text-[15px] font-semibold text-ink hover:text-primary">{post.author.name ?? 'Thành viên'}</Link>
                    {post.viaAi && <AiBadge client={post.aiClient} />}
                  </p>
                  <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted">
                    <Link href={c(`/community/${post.space.slug}`)} className="hover:text-primary">
                      {post.space.icon ?? (post.space.kind === 'GROUP' ? '👥' : '#')} {post.space.name}
                    </Link>
                    · <Link href={url} className="hover:text-primary" suppressHydrationWarning>{timeAgo(post.createdAt)}</Link>
                  </p>
                </div>
              </div>
              {post.content && <div className="mt-3 text-[15px]"><FeedMarkdown content={post.content} /></div>}
            </div>
            <div className="mx-5 flex items-center gap-1 border-y border-line/60 py-1.5 text-sm font-medium text-muted">
              <button type="button" onClick={like} aria-pressed={liked}
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 transition hover:bg-rose-500/10 hover:text-rose-600 ${liked ? 'text-rose-600' : ''}`}>
                <Heart key={bounce} className={`h-[18px] w-[18px] ${liked ? 'fill-current' : ''} ${bounce ? 'community-heart-bounce' : ''}`} />Thả tim{likes > 0 && <span className="tabular-nums">{likes}</span>}
              </button>
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5"><MessageCircle className="h-[18px] w-[18px]" />{count} bình luận</span>
              <button type="button" onClick={copyLink} className="ml-auto inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 transition hover:bg-ink/[0.05] hover:text-ink">
                <Share2 className="h-4 w-4" />Chia sẻ
              </button>
            </div>
            <div className="px-5 pb-5">
              {comments === null ? (
                <p className="mt-3 flex items-center gap-2 text-sm text-muted"><Loader2 className="h-4 w-4 animate-spin" />Đang tải bình luận…</p>
              ) : (
                <FeedComments postId={post.id} comments={comments} hidden={hidden} signedIn={signedIn} postCanDelete={post.canDelete} needLogin={needLogin}
                  answerId={answer?.id ?? null} onAnswer={post.question && post.canAnswer ? choose : undefined}
                  onAdded={cm => { setComments(cs => [...(cs ?? []), cm]); setCount(n => n + 1); }}
                  onRemoved={ids => {
                    setComments(cs => cs?.filter(x => !ids.includes(x.id)) ?? null); setCount(n => Math.max(0, n - ids.length));
                    if (answer && ids.includes(answer.id)) setAnswer(null);
                  }} />
              )}
            </div>
          </aside>
        </div>,
        document.body,
      )}
    </article>
  );
}
