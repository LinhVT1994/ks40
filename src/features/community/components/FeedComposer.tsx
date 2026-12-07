'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import { createPortal } from 'react-dom';
import { BarChart3, Eye, ImagePlus, Loader2, PenLine, Vote, X, CircleHelp } from 'lucide-react';
import { toast } from 'sonner';
import Avatar from '@/components/shared/Avatar';
import FeedMarkdown from './FeedMarkdown';
import { FEED_LIMITS } from '../lib/limits';
import { extractHashtags } from '../lib/hashtags';
import { CARD, COMPOSE_EVENT, type ComposeDetail } from '../lib/ui';
import type { FeedPostView } from '../server/community';
import { createPostAction, linkPreviewAction } from '../actions/community';
import { firstLenoteLink } from '../lib/links';
import type { LinkPreview } from '../server/link-preview';
import LinkCard from './LinkCard';
import PollEditor from './PollEditor';


/*
 * Writing a post by hand. On the page it is one box that looks like a text field; clicking it opens a dialog over the
 * page to write in: pick a channel or group (fixed on a space's own page), Markdown with a preview, up to four images,
 * a question, or a poll (Bình chọn: its options, one or several choices, whether members' AIs may vote, how long).
 * Closing it keeps the draft for next time.
 */

/** The channel or group last posted to from the feed, on this device. */
const LAST_SPACE_KEY = 'community-last-space';

export type SpaceOption = { slug: string; name: string; icon: string | null; kind: 'CHANNEL' | 'GROUP' };

export default function FeedComposer({ me, spaces, fixedSpace, onPosted, bare = false }: {
  me: { name: string | null; image: string | null };
  spaces: SpaceOption[];
  /** On a space's page, posts go there. */
  fixedSpace?: SpaceOption;
  onPosted: (post: FeedPostView) => void;
  /** No box on the page: the feed's top (CommunityHeader) opens the dialog instead. */
  bare?: boolean;
}) {
  const [space, setSpace] = useState(fixedSpace?.slug ?? spaces[0]?.slug ?? '');
  // Chosen by hand this time: the remembered channel no longer applies.
  const picked = useRef(false);
  const pick = (slug: string) => { picked.current = true; setSpace(slug); };
  // Opening the composer brings back the channel last posted to (kept on this device), unless one was chosen already.
  const recall = () => {
    if (fixedSpace || picked.current) return;
    const last = localStorage.getItem(LAST_SPACE_KEY);
    if (last && spaces.some(s => s.slug === last)) setSpace(last);
    picked.current = true;
  };
  const [content, setContent] = useState('');
  // The card of the first Lenote link being written (an article, a term…), as it will show under the post.
  const [card, setCard] = useState<LinkPreview | null>(null);
  const linkPath = firstLenoteLink(content)?.path ?? null;
  useEffect(() => {
    if (!linkPath) { setCard(null); return; }
    let live = true;
    const t = setTimeout(() => { void linkPreviewAction(linkPath).then(p => { if (live) setCard(p); }); }, 350);
    return () => { live = false; clearTimeout(t); };
  }, [linkPath]);
  const [images, setImages] = useState<string[]>([]);
  const [uploading, setUploading] = useState(0);
  const [preview, setPreview] = useState(false);
  // The writing happens in a dialog over the page; the card on the page only opens it (a draft waits there when closed).
  const [open, setOpen] = useState(false);
  // Asked as a question (Hỏi đáp): the author will choose a comment as its answer.
  const [question, setQuestion] = useState(false);
  // A poll under it: the options being written, and how it runs.
  const [poll, setPoll] = useState(false);
  const [options, setOptions] = useState<string[]>(['', '']);
  const [multiple, setMultiple] = useState(false);
  const [allowAi, setAllowAi] = useState(false);
  const [days, setDays] = useState<number | null>(7);
  const filled = options.map(o => o.trim()).filter(Boolean);
  const [pending, start] = useTransition();
  const fileRef = useRef<HTMLInputElement>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);
  const chosen = fixedSpace ?? spaces.find(s => s.slug === space);
  const tags = extractHashtags(content);
  const draft = !!content.trim() || images.length > 0;
  const where = chosen ? `${chosen.kind === 'GROUP' ? 'nhóm' : 'kênh'} ${chosen.name}` : '';

  const openComposer = (opts?: ComposeDetail) => {
    recall();
    if (opts?.question) { setQuestion(true); setPoll(false); }
    if (opts?.poll) { setPoll(true); setQuestion(false); }
    setOpen(true);
    if (opts?.photo) fileRef.current?.click();
  };

  // The feed's top box, the "n" key or a link to #compose opens the dialog.
  useEffect(() => {
    const onCompose = (e?: Event) => openComposer((e as CustomEvent<ComposeDetail> | undefined)?.detail ?? undefined);
    if (window.location.hash === '#compose') { onCompose(); history.replaceState(null, '', window.location.pathname + window.location.search); }
    window.addEventListener(COMPOSE_EVENT, onCompose);
    return () => window.removeEventListener(COMPOSE_EVENT, onCompose);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // While open: Escape closes it, the page behind stays still.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !pending) setOpen(false); };
    document.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = overflow; };
  }, [open, pending]);

  const upload = async (files: FileList | null) => {
    const list = [...(files ?? [])].slice(0, FEED_LIMITS.images - images.length);
    if (!list.length) return;
    setUploading(n => n + list.length);
    await Promise.all(list.map(async file => {
      try {
        const fd = new FormData();
        fd.append('file', file);
        const res = await fetch('/api/feed/upload', { method: 'POST', body: fd });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error ?? 'Không tải được ảnh.');
        setImages(i => (i.length < FEED_LIMITS.images ? [...i, json.url] : i));
      } catch (e) {
        toast.error((e as Error).message);
      } finally {
        setUploading(n => n - 1);
      }
    }));
    if (fileRef.current) fileRef.current.value = '';
  };

  const submit = () => start(async () => {
    const r = await createPostAction({ space, content, images, question, poll: poll ? { options: filled, multiple, allowAi, days } : null });
    if (!r.ok) { toast.error(r.error); return; }
    if (!fixedSpace) localStorage.setItem(LAST_SPACE_KEY, space);
    if (r.post) onPosted(r.post);
    setContent(''); setImages([]); setPreview(false); setQuestion(false); setOpen(false);
    const wasPoll = poll;
    setPoll(false); setOptions(['', '']); setMultiple(false); setAllowAi(false); setDays(7);
    if (wasPoll) { toast.success(`Đã đăng bình chọn vào ${chosen?.name ?? 'Feed'}.`); return; }
    toast.success(question ? `Đã đăng câu hỏi vào ${chosen?.name ?? 'Feed'}. Khi có câu trả lời đúng, hãy chọn làm lời giải.` : `Đã đăng vào ${chosen?.name ?? 'Feed'}.`);
  });

  if (!spaces.length && !fixedSpace) return null;

  const dialog = (
    <div className="fixed inset-0 z-[300] flex items-end justify-center sm:items-start sm:p-4 sm:pt-[10vh]" role="dialog" aria-modal="true" aria-labelledby="compose-title">
      <button type="button" aria-label="Đóng" onClick={() => !pending && setOpen(false)} className="absolute inset-0 bg-zinc-950/50 backdrop-blur-sm" />
      <div className="relative flex max-h-[92dvh] w-full max-w-2xl flex-col rounded-t-3xl border border-line bg-white shadow-2xl sm:rounded-3xl dark:bg-slate-900">
        <header className="flex items-center gap-3 border-b border-line/60 px-5 py-3.5">
          <span aria-hidden className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${poll
            ? 'bg-primary/10 text-primary' : question ? 'bg-amber-400/15 text-amber-600' : 'bg-ink/[0.05] text-ink/70 dark:bg-white/[0.07]'}`}>
            {poll ? <BarChart3 className="h-[18px] w-[18px]" /> : question ? <CircleHelp className="h-[18px] w-[18px]" /> : <PenLine className="h-[18px] w-[18px]" />}
          </span>
          <div className="min-w-0 flex-1">
            <h2 id="compose-title" className="text-[16px] font-semibold leading-tight text-ink">{poll ? 'Tạo bình chọn' : question ? 'Đặt câu hỏi' : 'Tạo bài viết'}</h2>
            <p className="mt-0.5 truncate text-[12.5px] text-muted">{poll
              ? 'Viết câu hỏi, thêm các phương án; mọi người chọn và bình luận lý do.'
              : question ? 'Chọn một bình luận làm lời giải khi đã xong.' : 'Chia sẻ kinh nghiệm, tài liệu hay một mẹo nhỏ.'}</p>
          </div>
          <button type="button" onClick={() => setOpen(false)} disabled={pending} aria-label="Đóng" className="rounded-full p-1.5 text-muted transition hover:bg-ink/[0.05] hover:text-ink"><X className="h-5 w-5" /></button>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          <div className="flex items-center gap-3">
            <Avatar src={me.image} name={me.name} size={40} className="shrink-0" />
            <div className="min-w-0">
              <p className="truncate text-[14.5px] font-semibold text-ink">{me.name ?? 'Bạn'}</p>
              {fixedSpace && <p className="truncate text-[12.5px] text-muted">Đăng vào {where}</p>}
            </div>
          </div>

          {!fixedSpace && spaces.length > 1 && (
            // Where it goes: one tap, the channels then the groups. The last one used comes back next time.
            <div role="radiogroup" aria-label="Đăng vào" className="-mx-1 mt-3 flex items-center gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:none]">
              <span className="shrink-0 pr-0.5 text-xs font-medium text-muted">Đăng vào</span>
              {spaces.map((s, i) => {
                const on = s.slug === space;
                const firstGroup = s.kind === 'GROUP' && spaces[i - 1]?.kind !== 'GROUP';
                return (
                  <span key={s.slug} className="flex shrink-0 items-center gap-1.5">
                    {firstGroup && <span aria-hidden className="mx-0.5 h-4 w-px bg-line" />}
                    <button type="button" role="radio" aria-checked={on} onClick={() => pick(s.slug)}
                      className={`inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-full px-3 text-[13px] font-medium transition ${on
                        ? 'bg-primary text-white shadow-[0_6px_14px_-8px] shadow-primary/70' : 'bg-ink/[0.04] text-ink/75 hover:bg-primary/10 hover:text-primary dark:bg-white/[0.06]'}`}>
                      <span aria-hidden className="text-[13px] leading-none">{s.icon ?? (s.kind === 'GROUP' ? '👥' : '#')}</span>{s.name}
                    </button>
                  </span>
                );
              })}
            </div>
          )}

          {preview && content.trim() ? (
            <div className="mt-3 min-h-[180px] rounded-2xl bg-ink/[0.03] px-4 py-3 dark:bg-white/[0.04]"><FeedMarkdown content={content} /></div>
          ) : (
            <textarea ref={textRef} autoFocus value={content} onChange={e => setContent(e.target.value)} maxLength={FEED_LIMITS.post}
              onKeyDown={e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); submit(); } }}
              placeholder={poll ? 'Câu hỏi bình chọn, ví dụ: Đâu là AI tốt nhất cho xây dựng? Viết thêm vài dòng nếu cần.' : question ? 'Bạn đang vướng gì? Mô tả vấn đề, đã thử những gì, lỗi báo ra sao…' : where ? `Chia sẻ gì đó với ${where}…` : 'Chia sẻ gì đó…'}
              className={`field-sizing-content mt-3 block w-full ${poll ? 'min-h-[88px]' : 'min-h-[180px]'} resize-none bg-transparent px-1 py-1 text-[17px] leading-relaxed text-ink outline-none placeholder:text-muted sm:text-[16px]`} />
          )}

          {tags.length > 0 && (
            <p className="mt-1 flex flex-wrap items-center gap-1.5 px-1">
              {tags.map(t => <span key={t} className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">#{t}</span>)}
            </p>
          )}

          {poll && (
            <PollEditor options={options} setOptions={setOptions} multiple={multiple} setMultiple={setMultiple}
              allowAi={allowAi} setAllowAi={setAllowAi} days={days} setDays={setDays}
              onRemove={() => { setPoll(false); textRef.current?.focus(); }} />
          )}

          {card && images.length === 0 && uploading === 0 && <LinkCard preview={card} still />}

          {(images.length > 0 || uploading > 0) && (
            <div className="mt-3 flex flex-wrap gap-2">
              {images.map(src => (
                <span key={src} className="group relative h-24 w-24 overflow-hidden rounded-xl bg-ink/[0.05]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={src} alt="" className="h-full w-full object-cover" />
                  <button type="button" onClick={() => setImages(i => i.filter(x => x !== src))} aria-label="Bỏ ảnh"
                    className="absolute right-1 top-1 rounded-full bg-black/60 p-0.5 text-white opacity-0 transition group-hover:opacity-100 focus:opacity-100"><X className="h-3.5 w-3.5" /></button>
                </span>
              ))}
              {Array.from({ length: uploading }, (_, i) => (
                <span key={i} className="flex h-24 w-24 items-center justify-center rounded-xl bg-ink/[0.05]"><Loader2 className="h-5 w-5 animate-spin text-muted" /></span>
              ))}
            </div>
          )}
        </div>

        <footer className="flex flex-wrap items-center gap-2 border-t border-line/60 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <button type="button" onClick={() => fileRef.current?.click()} disabled={images.length + uploading >= FEED_LIMITS.images}
            className="inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-sm text-muted transition hover:bg-ink/[0.05] hover:text-ink disabled:opacity-40 dark:hover:bg-white/10">
            <ImagePlus className="h-4 w-4 text-emerald-500" />Ảnh
          </button>
          <button type="button" onClick={() => setPreview(p => !p)} disabled={!content.trim()} aria-pressed={preview}
            className={`inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-sm transition hover:bg-ink/[0.05] disabled:opacity-40 dark:hover:bg-white/10 ${preview ? 'text-primary' : 'text-muted hover:text-ink'}`}>
            {preview ? <PenLine className="h-4 w-4" /> : <Eye className="h-4 w-4" />}{preview ? 'Viết' : 'Xem trước'}
          </button>
          <button type="button" onClick={() => { setPoll(v => !v); setQuestion(false); textRef.current?.focus(); }} aria-pressed={poll}
            title="Bình chọn: mọi người chọn một trong các phương án và bình luận lý do."
            className={`inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-sm transition ${poll
              ? 'bg-primary/10 font-semibold text-primary ring-1 ring-primary/30' : 'text-muted hover:bg-ink/[0.05] hover:text-ink dark:hover:bg-white/10'}`}>
            <Vote className="h-4 w-4 text-primary" />Bình chọn
          </button>
          <button type="button" onClick={() => { setQuestion(v => !v); setPoll(false); textRef.current?.focus(); }} aria-pressed={question}
            title="Câu hỏi: bạn chọn một bình luận làm lời giải, bài hiện là đã giải quyết."
            className={`inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-sm transition ${question
              ? 'bg-amber-500/15 font-semibold text-amber-700 ring-1 ring-amber-500/30 dark:text-amber-300' : 'text-muted hover:bg-ink/[0.05] hover:text-ink dark:hover:bg-white/10'}`}>
            <CircleHelp className="h-4 w-4 text-amber-500" />Câu hỏi
          </button>
          <span className="ml-auto flex items-center gap-3">
            {content.length > FEED_LIMITS.post * 0.8 && <span className="text-xs tabular-nums text-amber-600">{content.length}/{FEED_LIMITS.post}</span>}
            <button type="button" onClick={submit} disabled={pending || uploading > 0 || (!content.trim() && !images.length) || (poll && (!content.trim() || filled.length < 2))}
              className="ui-pill ui-pill-primary !h-9 inline-flex items-center gap-2 !px-5 disabled:opacity-50">
              {pending && <Loader2 className="h-4 w-4 animate-spin" />}{poll ? 'Đăng bình chọn' : question ? 'Đăng câu hỏi' : 'Đăng'}
            </button>
          </span>
        </footer>
      </div>
    </div>
  );

  const fileInput = <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,image/gif" multiple hidden onChange={e => upload(e.target.files)} />;
  if (bare) return <>{fileInput}{open && createPortal(dialog, document.body)}</>;

  return (
    <div id="compose" className={`${CARD} scroll-mt-20 p-4 sm:p-5`}>
      {fileInput}
      {/* On the page: a box that looks like a text field and opens the dialog; a picture or a question is one click away. */}
      <div className="flex items-center gap-3">
        <Avatar src={me.image} name={me.name} size={40} className="shrink-0" />
        <button type="button" onClick={() => openComposer()} aria-haspopup="dialog"
          className="min-w-0 flex-1 truncate rounded-full bg-ink/[0.04] px-4 py-2.5 text-left text-[15px] text-muted transition hover:bg-ink/[0.07] dark:bg-white/[0.05] dark:hover:bg-white/[0.08]">
          {draft ? <span className="text-ink/80">Tiếp tục bài đang viết…</span> : where ? `Chia sẻ gì đó với ${where}…` : 'Chia sẻ gì đó…'}
        </button>
        <div className="flex shrink-0 items-center gap-1">
          <button type="button" onClick={() => openComposer({ question: true })} title="Đặt câu hỏi"
            className="inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-sm font-medium text-ink/70 transition hover:bg-amber-500/10 hover:text-amber-700">
            <CircleHelp className="h-4 w-4 text-amber-500" /><span className="hidden sm:inline">Hỏi</span>
          </button>
          <button type="button" onClick={() => openComposer({ photo: true })} disabled={uploading > 0} title="Đăng ảnh"
            className="inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-sm font-medium text-ink/70 transition hover:bg-emerald-500/10 hover:text-emerald-600">
            <ImagePlus className="h-4 w-4 text-emerald-500" /><span className="hidden sm:inline">Ảnh</span>
          </button>
        </div>
      </div>
      {open && createPortal(dialog, document.body)}
    </div>
  );
}
