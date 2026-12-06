'use client';

import React, { useEffect, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { ArticleStatus } from '@prisma/client';
import { Ban, Clock, FileText, Film, Loader2, Play, Search, Trash2, Upload, X, Youtube } from 'lucide-react';
import { toast } from 'sonner';
import TopicSelector from '@/components/shared/editor/TopicSelector';
import type { TopicItem } from '@/features/admin/actions/topic';
import { deleteShortAction, rejectShortAction, saveShortAction, searchArticlesForShortAction } from '../actions';
import { parseYouTubeId, youTubeEmbed, youTubeShortUrl, youTubeThumbnail } from '../youtube';

type LinkedArticle = { id: string; title: string; slug: string; topicId: string };

export type ShortFormInitial = {
  id: string;
  youtubeId: string | null;
  videoUrl: string | null;
  posterUrl: string | null;
  title: string;
  caption: string | null;
  status: ArticleStatus;
  topicId: string | null;
  author?: { id: string; name: string | null };
  article: LinkedArticle | null;
};

/** `admin`: Studio, publishes any short. `writer`: a writer's own shorts, which go to an admin for review. */
export type ShortFormMode = 'admin' | 'writer';

const INPUT = 'w-full rounded-xl border border-zinc-200 bg-white px-4 py-2.5 text-sm text-zinc-800 outline-none transition-all placeholder:text-zinc-400 focus:border-primary/60 focus:ring-4 focus:ring-primary/10 dark:border-white/10 dark:bg-white/[0.04] dark:text-slate-100';

const VIDEO_MAX = 200 * 1024 * 1024;

/** Sends a video file to /api/upload/video, reporting progress (0–1); resolves to its URL. */
function sendVideo(file: File, onProgress: (p: number) => void): Promise<string> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/upload/video');
    xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream');
    xhr.upload.onprogress = e => { if (e.lengthComputable) onProgress(e.loaded / e.total); };
    xhr.onload = () => {
      let body: { url?: string; error?: string } = {};
      try { body = JSON.parse(xhr.responseText); } catch { /* not JSON */ }
      if (xhr.status < 300 && body.url) resolve(body.url);
      else reject(new Error(body.error ?? 'Tải video lên thất bại.'));
    };
    xhr.onerror = () => reject(new Error('Mất kết nối khi tải video lên.'));
    xhr.send(file);
  });
}

/** A JPEG of the frame at 1s (or mid-video for a very short clip), at most 720px wide: the poster. */
function capturePoster(src: string): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const v = document.createElement('video');
    v.muted = true;
    v.playsInline = true;
    v.preload = 'auto';
    v.onloadedmetadata = () => { v.currentTime = Math.min(1, (v.duration || 0) / 2); };
    v.onseeked = () => {
      const scale = Math.min(1, 720 / v.videoWidth);
      const c = document.createElement('canvas');
      c.width = Math.round(v.videoWidth * scale);
      c.height = Math.round(v.videoHeight * scale);
      const ctx = c.getContext('2d');
      if (!ctx) { reject(new Error('canvas')); return; }
      ctx.drawImage(v, 0, 0, c.width, c.height);
      c.toBlob(b => (b ? resolve(b) : reject(new Error('poster'))), 'image/jpeg', 0.85);
    };
    v.onerror = () => reject(new Error('poster'));
    v.src = src;
  });
}

async function uploadImage(blob: Blob): Promise<string> {
  const fd = new FormData();
  fd.append('file', blob, 'poster.jpg');
  const res = await fetch('/api/upload', { method: 'POST', body: fd });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body.url) throw new Error(body.error ?? 'poster');
  return body.url;
}

const mb = (n: number) => `${(n / 1024 / 1024).toFixed(1)} MB`;

/**
 * Add or edit a short: its video (a file uploaded to Lenote, or the link of a Short the author posted on YouTube),
 * the article it sums up, words.
 */
export default function ShortForm({ initial, topics, mode = 'admin' }: { initial?: ShortFormInitial; topics: TopicItem[]; mode?: ShortFormMode }) {
  const writer = mode === 'writer';
  const back = writer ? '/write/shorts' : '/admin/shorts';
  const router = useRouter();
  const [pending, start] = useTransition();
  const [source, setSource] = useState<'upload' | 'youtube'>(initial?.youtubeId ? 'youtube' : 'upload');
  const [videoUrl, setVideoUrl] = useState(initial?.videoUrl ?? '');
  const [posterUrl, setPosterUrl] = useState<string | null>(initial?.posterUrl ?? null);
  const [localSrc, setLocalSrc] = useState<string | null>(null);
  const [file, setFile] = useState<{ name: string; size: number } | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [dragging, setDragging] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const [link, setLink] = useState(initial?.youtubeId ? youTubeShortUrl(initial.youtubeId) : '');
  const [title, setTitle] = useState(initial?.title ?? '');
  const [caption, setCaption] = useState(initial?.caption ?? '');
  // A writer picks "send for review" or "draft"; an admin "publish" or "draft" (a short waiting for review opens on "publish").
  const [status, setStatus] = useState<ArticleStatus>(() => {
    if (writer) return initial?.status === ArticleStatus.DRAFT ? ArticleStatus.DRAFT : ArticleStatus.PENDING;
    return initial?.status === ArticleStatus.DRAFT ? ArticleStatus.DRAFT : ArticleStatus.PUBLISHED;
  });
  const reviewing = !writer && (initial?.status === ArticleStatus.PENDING || initial?.status === ArticleStatus.REJECTED);
  const [topicId, setTopicId] = useState(initial?.topicId ?? '');
  const [article, setArticle] = useState<LinkedArticle | null>(initial?.article ?? null);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<(LinkedArticle & { thumbnail: string | null })[]>([]);
  const [searching, setSearching] = useState(false);
  const [preview, setPreview] = useState(false);

  const youtubeId = parseYouTubeId(link);
  const uploading = progress !== null;
  const hasVideo = source === 'upload' ? !!videoUrl : !!youtubeId;

  // The local copy plays in the preview while it uploads; let it go when replaced or on leaving.
  useEffect(() => () => { if (localSrc) URL.revokeObjectURL(localSrc); }, [localSrc]);

  const upload = async (f: File) => {
    if (!/^video\//.test(f.type)) { toast.error('Chọn file video (MP4, MOV hoặc WebM).'); return; }
    if (f.size > VIDEO_MAX) { toast.error(`Video quá lớn (${mb(f.size)}). Tối đa 200 MB.`); return; }
    const local = URL.createObjectURL(f);
    setLocalSrc(local);
    setFile({ name: f.name, size: f.size });
    setVideoUrl('');
    setPosterUrl(null);
    setProgress(0);
    try {
      const [url, poster] = await Promise.all([
        sendVideo(f, setProgress),
        capturePoster(local).then(uploadImage).catch(() => null),
      ]);
      setVideoUrl(url);
      setPosterUrl(poster);
      if (!title.trim()) setTitle(f.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').slice(0, 150));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Tải video lên thất bại.');
      setLocalSrc(null);
      setFile(null);
    } finally {
      setProgress(null);
    }
  };

  // Article search, as the writer types.
  useEffect(() => {
    if (article) return;
    let live = true;
    const t = setTimeout(async () => {
      setSearching(true);
      const found = await searchArticlesForShortAction(query).catch(() => []);
      if (live) { setResults(found); setSearching(false); }
    }, 250);
    return () => { live = false; clearTimeout(t); };
  }, [query, article]);

  const pick = (a: LinkedArticle) => {
    setArticle(a);
    if (!title.trim()) setTitle(a.title);
    if (!topicId) setTopicId(a.topicId);
  };

  const save = () => start(async () => {
    const media = source === 'upload' ? { videoUrl, posterUrl, link: '' } : { link, videoUrl: null, posterUrl: null };
    const res = await saveShortAction({ ...media, title, caption, status, topicId: topicId || null, articleId: article?.id ?? null }, initial?.id);
    if (!res.success) { toast.error(res.error); return; }
    toast.success(
      status === ArticleStatus.PENDING ? 'Đã gửi Short, chờ admin duyệt'
        : status === ArticleStatus.DRAFT ? 'Đã lưu nháp'
          : reviewing ? 'Đã duyệt và đăng Short' : initial ? 'Đã lưu Short' : 'Đã đăng Short',
    );
    router.push(back);
    router.refresh();
  });

  const reject = () => {
    if (!initial || !confirm('Từ chối Short này? Tác giả sẽ nhận thông báo để sửa và gửi lại.')) return;
    start(async () => {
      const res = await rejectShortAction(initial.id);
      if (!res.success) { toast.error(res.error); return; }
      toast.success('Đã từ chối Short');
      router.push(back);
      router.refresh();
    });
  };

  const remove = () => {
    if (!initial || !confirm('Xoá Short này khỏi Lenote? Video trên YouTube không bị ảnh hưởng.')) return;
    start(async () => {
      const res = await deleteShortAction(initial.id);
      if (!res.success) { toast.error(res.error); return; }
      toast.success('Đã xoá Short');
      router.push(back);
      router.refresh();
    });
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
      <div className="space-y-6">
        {/* Video */}
        <section className="ui-admin-card space-y-3 p-5 md:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-sm font-semibold text-zinc-800 dark:text-white">Video</h2>
            <div className="grid grid-cols-2 gap-1 rounded-xl bg-zinc-100 p-1 text-[13px] dark:bg-white/5" role="tablist" aria-label="Nguồn video">
              {([['upload', 'Tải video lên', Upload], ['youtube', 'Link YouTube', Youtube]] as const).map(([v, label, Icon]) => (
                <button key={v} type="button" role="tab" aria-selected={source === v} onClick={() => { setSource(v); setPreview(false); }} disabled={uploading}
                  className={`flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 font-medium transition-all ${source === v ? 'bg-white text-zinc-900 shadow-sm dark:bg-slate-700 dark:text-white' : 'text-zinc-500 hover:text-zinc-800 dark:hover:text-white'}`}>
                  <Icon className="h-3.5 w-3.5" /> {label}
                </button>
              ))}
            </div>
          </div>

          {source === 'upload' ? (
            <>
              <input ref={fileInput} type="file" accept="video/mp4,video/quicktime,video/webm" hidden aria-label="Chọn file video"
                onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) upload(f); }} />
              {file || videoUrl ? (
                <div className="space-y-2 rounded-xl border border-zinc-200 bg-zinc-50 px-4 py-3 dark:border-white/10 dark:bg-white/[0.03]">
                  <div className="flex items-center gap-3">
                    <Film className="h-4 w-4 shrink-0 text-primary" />
                    <span className="min-w-0 flex-1 truncate text-sm font-medium text-zinc-800 dark:text-slate-100">{file?.name ?? 'Video đã tải lên'}</span>
                    {file && <span className="shrink-0 text-xs tabular-nums text-zinc-400">{mb(file.size)}</span>}
                    <button type="button" onClick={() => fileInput.current?.click()} disabled={uploading}
                      className="shrink-0 rounded-lg px-2.5 py-1 text-xs font-medium text-zinc-600 hover:bg-zinc-200/70 disabled:opacity-40 dark:text-slate-300 dark:hover:bg-white/10">
                      Đổi video
                    </button>
                  </div>
                  {uploading ? (
                    <div className="flex items-center gap-3">
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-zinc-200 dark:bg-white/10">
                        <div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${Math.round(progress * 100)}%` }} />
                      </div>
                      <span className="w-10 text-right text-xs tabular-nums text-zinc-500">{Math.round(progress * 100)}%</span>
                    </div>
                  ) : videoUrl && <p className="text-xs text-emerald-600 dark:text-emerald-400">Đã tải lên. Video phát ngay trên Lenote.</p>}
                </div>
              ) : (
                <button type="button" onClick={() => fileInput.current?.click()}
                  onDragOver={e => { e.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)}
                  onDrop={e => { e.preventDefault(); setDragging(false); const f = e.dataTransfer.files[0]; if (f) upload(f); }}
                  className={`flex w-full flex-col items-center gap-2 rounded-xl border-2 border-dashed px-6 py-8 text-center transition-colors ${dragging ? 'border-primary bg-primary/5' : 'border-zinc-200 hover:border-zinc-300 hover:bg-zinc-50 dark:border-white/10 dark:hover:bg-white/[0.03]'}`}>
                  <Upload className="h-6 w-6 text-zinc-400" />
                  <span className="text-sm font-medium text-zinc-700 dark:text-slate-200">Kéo video vào đây, hoặc bấm để chọn</span>
                  <span className="text-xs text-zinc-400">MP4, MOV hoặc WebM · video dọc 9:16 · tối đa 200 MB</span>
                </button>
              )}
            </>
          ) : (
            <>
              <p className="text-[13px] text-zinc-500">Đăng Short lên kênh YouTube của bạn trước, rồi dán link vào đây.</p>
              <div className="relative">
                <Youtube className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-rose-500" />
                <input value={link} onChange={e => { setLink(e.target.value); setPreview(false); }}
                  placeholder="https://youtube.com/shorts/…" aria-label="Link YouTube Short"
                  className={`${INPUT} pl-10 ${link && !youtubeId ? 'border-rose-400 focus:border-rose-400 focus:ring-rose-500/10' : ''}`} />
              </div>
              {link && !youtubeId && <p className="text-xs text-rose-500">Không đọc được link này. Dán link dạng youtube.com/shorts/… hoặc youtu.be/…</p>}
            </>
          )}
        </section>

        {/* Article */}
        <section className="ui-admin-card space-y-3 p-5 md:p-6">
          <h2 className="text-sm font-semibold text-zinc-800 dark:text-white">Bài viết được tóm tắt</h2>
          <p className="text-[13px] text-zinc-500">Người xem sẽ có nút &ldquo;Đọc bài đầy đủ&rdquo; dẫn tới bài này. Có thể bỏ trống.</p>
          {article ? (
            <div className="flex items-center gap-3 rounded-xl border border-zinc-200 bg-zinc-50 px-4 py-3 dark:border-white/10 dark:bg-white/[0.03]">
              <FileText className="h-4 w-4 shrink-0 text-primary" />
              <a href={`/article/${article.slug}`} target="_blank" rel="noreferrer" className="min-w-0 flex-1 truncate text-sm font-medium text-zinc-800 hover:text-primary dark:text-slate-100">{article.title}</a>
              <button type="button" onClick={() => { setArticle(null); setQuery(''); }} aria-label="Bỏ chọn bài viết"
                className="grid h-7 w-7 place-items-center rounded-lg text-zinc-400 hover:bg-zinc-200/70 hover:text-zinc-700 dark:hover:bg-white/10">
                <X className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <div>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
                <input value={query} onChange={e => setQuery(e.target.value)} placeholder={writer ? 'Tìm bài đã đăng của bạn…' : 'Tìm bài đã đăng theo tiêu đề…'}
                  aria-label="Tìm bài viết" className={`${INPUT} pl-10`} />
                {searching && <Loader2 className="absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-zinc-400" />}
              </div>
              <ul className="mt-2 divide-y divide-zinc-100 overflow-hidden rounded-xl border border-zinc-200 dark:divide-white/5 dark:border-white/10">
                {results.map(a => (
                  <li key={a.id}>
                    <button type="button" onClick={() => pick(a)}
                      className="flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm text-zinc-700 transition-colors hover:bg-zinc-50 dark:text-slate-200 dark:hover:bg-white/5">
                      {a.thumbnail
                        // eslint-disable-next-line @next/next/no-img-element
                        ? <img src={a.thumbnail} alt="" className="h-8 w-12 shrink-0 rounded-md object-cover" />
                        : <span className="grid h-8 w-12 shrink-0 place-items-center rounded-md bg-zinc-100 dark:bg-white/5"><FileText className="h-3.5 w-3.5 text-zinc-400" /></span>}
                      <span className="min-w-0 truncate">{a.title}</span>
                    </button>
                  </li>
                ))}
                {!searching && results.length === 0 && <li className="px-4 py-3 text-sm text-zinc-400">Không có bài nào khớp.</li>}
              </ul>
            </div>
          )}
        </section>

        {/* Words */}
        <section className="ui-admin-card space-y-4 p-5 md:p-6">
          <label className="block space-y-1.5">
            <span className="flex justify-between text-sm font-semibold text-zinc-800 dark:text-white">Tiêu đề <span className="text-xs font-normal tabular-nums text-zinc-400">{title.length}/150</span></span>
            <input value={title} onChange={e => setTitle(e.target.value.slice(0, 150))} placeholder="Git rebase trong 60 giây" className={INPUT} />
          </label>
          <label className="block space-y-1.5">
            <span className="flex justify-between text-sm font-semibold text-zinc-800 dark:text-white">Chú thích <span className="text-xs font-normal tabular-nums text-zinc-400">{caption.length}/500</span></span>
            <textarea value={caption} onChange={e => setCaption(e.target.value.slice(0, 500))} rows={3}
              placeholder="Một hai câu hiện dưới video (tuỳ chọn)" className={`${INPUT} resize-none`} />
          </label>
          <div className="space-y-1.5">
            <span className="block text-sm font-semibold text-zinc-800 dark:text-white">Chủ đề <span className="font-normal text-zinc-400">· hiện dưới video</span></span>
            <TopicSelector topics={topics} selectedId={topicId} onSelect={setTopicId} className="w-full" />
          </div>
        </section>
      </div>

      {/* Preview and publishing */}
      <aside className="space-y-4 lg:sticky lg:top-6 lg:self-start">
        <div className="relative mx-auto aspect-[9/16] w-full max-w-[300px] overflow-hidden rounded-2xl bg-zinc-900 shadow-lg">
          {source === 'upload' ? (
            localSrc || videoUrl ? (
              <video src={localSrc ?? videoUrl} poster={posterUrl ?? undefined} controls playsInline preload="metadata"
                aria-label="Xem thử" className="absolute inset-0 h-full w-full bg-black object-contain" />
            ) : (
              <div className="grid h-full place-items-center p-6 text-center text-sm text-zinc-500">
                <span><Film className="mx-auto mb-2 h-8 w-8 text-zinc-600" />Chọn video để xem trước</span>
              </div>
            )
          ) : youtubeId ? (
            preview ? (
              <iframe src={youTubeEmbed(youtubeId, { muted: false })} title="Xem thử" allow="autoplay; encrypted-media" className="absolute inset-0 h-full w-full border-0" />
            ) : (
              <button type="button" onClick={() => setPreview(true)} className="group absolute inset-0" aria-label="Xem thử video">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={youTubeThumbnail(youtubeId)} alt="" className="h-full w-full object-cover" />
                <Play className="absolute left-1/2 top-1/2 h-12 w-12 -translate-x-1/2 -translate-y-1/2 fill-white text-white drop-shadow transition-transform group-hover:scale-110" />
              </button>
            )
          ) : (
            <div className="grid h-full place-items-center p-6 text-center text-sm text-zinc-500">
              <span><Youtube className="mx-auto mb-2 h-8 w-8 text-zinc-600" />Dán link để xem trước</span>
            </div>
          )}
        </div>

        <div className="ui-admin-card space-y-3 p-4">
          <ReviewNote writer={writer} initial={initial} />
          <div className="grid grid-cols-2 gap-1 rounded-xl bg-zinc-100 p-1 dark:bg-white/5" role="radiogroup" aria-label="Trạng thái">
            {(writer
              ? [[ArticleStatus.PENDING, 'Gửi duyệt'], [ArticleStatus.DRAFT, 'Nháp']] as const
              : [[ArticleStatus.PUBLISHED, 'Đăng'], [ArticleStatus.DRAFT, 'Nháp']] as const
            ).map(([v, label]) => (
              <button key={v} type="button" role="radio" aria-checked={status === v} onClick={() => setStatus(v)}
                className={`rounded-lg py-2 text-sm font-medium transition-all ${status === v ? 'bg-white text-zinc-900 shadow-sm dark:bg-slate-700 dark:text-white' : 'text-zinc-500 hover:text-zinc-800 dark:hover:text-white'}`}>
                {label}
              </button>
            ))}
          </div>
          <button type="button" onClick={save} disabled={pending || uploading || !hasVideo || !title.trim()}
            className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-zinc-900 text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-40 dark:bg-white dark:text-zinc-900">
            {pending && <Loader2 className="h-4 w-4 animate-spin" />}
            {status === ArticleStatus.DRAFT ? 'Lưu nháp'
              : status === ArticleStatus.PENDING ? 'Gửi duyệt'
                : reviewing ? 'Duyệt và đăng' : initial ? 'Lưu thay đổi' : 'Đăng Short'}
          </button>
          {reviewing && initial?.status === ArticleStatus.PENDING && (
            <button type="button" onClick={reject} disabled={pending}
              className="flex h-10 w-full items-center justify-center gap-2 rounded-xl text-sm font-medium text-amber-700 ring-1 ring-amber-500/30 transition-colors hover:bg-amber-500/10 dark:text-amber-400">
              <Ban className="h-4 w-4" /> Từ chối
            </button>
          )}
          {initial && (
            <button type="button" onClick={remove} disabled={pending}
              className="flex h-10 w-full items-center justify-center gap-2 rounded-xl text-sm font-medium text-rose-600 transition-colors hover:bg-rose-500/10">
              <Trash2 className="h-4 w-4" /> Xoá Short
            </button>
          )}
        </div>
      </aside>
    </div>
  );
}

/** Where the short stands in review, above the buttons. */
function ReviewNote({ writer, initial }: { writer: boolean; initial?: ShortFormInitial }) {
  const box = 'flex gap-2 rounded-xl px-3 py-2.5 text-xs leading-relaxed';
  if (writer) {
    if (initial?.status === ArticleStatus.REJECTED) {
      return <p className={`${box} bg-rose-500/10 text-rose-700 dark:text-rose-300`}><Ban className="mt-0.5 h-3.5 w-3.5 shrink-0" /> Short chưa được duyệt. Sửa lại rồi gửi duyệt lần nữa.</p>;
    }
    if (initial?.status === ArticleStatus.PENDING) {
      return <p className={`${box} bg-amber-500/10 text-amber-800 dark:text-amber-300`}><Clock className="mt-0.5 h-3.5 w-3.5 shrink-0" /> Đang chờ admin duyệt.</p>;
    }
    if (initial?.status === ArticleStatus.PUBLISHED) {
      return <p className={`${box} bg-zinc-100 text-zinc-600 dark:bg-white/5 dark:text-slate-300`}><Clock className="mt-0.5 h-3.5 w-3.5 shrink-0" /> Short đang hiện trên Lenote. Lưu thay đổi sẽ gửi duyệt lại.</p>;
    }
    return <p className={`${box} bg-zinc-100 text-zinc-600 dark:bg-white/5 dark:text-slate-300`}><Clock className="mt-0.5 h-3.5 w-3.5 shrink-0" /> Short được admin duyệt rồi mới hiện trên trang Shorts.</p>;
  }
  if (initial?.status === ArticleStatus.PENDING) {
    return <p className={`${box} bg-amber-500/10 text-amber-800 dark:text-amber-300`}><Clock className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {initial.author?.name ?? 'Tác giả'} gửi Short này, đang chờ duyệt.</p>;
  }
  return null;
}
