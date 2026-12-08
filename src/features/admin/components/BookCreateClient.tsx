'use client';

import Image from 'next/image';
import { useRef, useState, useTransition, type DragEvent } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, Globe, ImagePlus, Link as LinkIcon, Loader2, Lock, Trash2, Users } from 'lucide-react';
import { toast } from 'sonner';
import type { ArticleAudience, BookFormat } from '@prisma/client';
import BookFormatPicker from './BookFormatPicker';
import BookCoverPlaceholder from './BookCoverPlaceholder';
import { createBookAction } from '@/features/admin/actions/book';
import { slugify } from '@/lib/slugify';
import { uploadImage } from '@/lib/compress-image';

const AUDIENCES: { id: ArticleAudience; label: string; hint: string; icon: typeof Globe }[] = [
  { id: 'PUBLIC', label: 'Công khai', hint: 'Ai cũng đọc được', icon: Globe },
  { id: 'MEMBERS', label: 'Thành viên', hint: 'Cần đăng nhập', icon: Users },
  { id: 'PREMIUM', label: 'Premium', hint: 'Chỉ hội viên trả phí', icon: Lock },
];

const field = 'w-full rounded-xl border border-zinc-200 bg-white px-3.5 py-2.5 text-sm text-zinc-900 outline-none transition placeholder:text-zinc-400 focus:border-primary/50 focus:ring-2 focus:ring-primary/15 dark:border-white/10 dark:bg-white/5 dark:text-white';
const label = 'mb-2 block text-sm font-semibold text-zinc-800 dark:text-white';

export default function BookCreateClient() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState('');
  const [form, setForm] = useState({
    title: '', slug: '', description: '', cover: '',
    audience: 'PUBLIC' as ArticleAudience, published: false, format: 'DESIGN' as BookFormat,
  });
  const coverRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false);

  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) =>
    setForm(f => ({ ...f, [k]: v, ...(k === 'title' ? { slug: slugify(v as string) } : {}) }));

  const upload = async (file: File | undefined) => {
    if (!file || !file.type.startsWith('image/')) return;
    setUploading(true);
    const preview = URL.createObjectURL(file);
    set('cover', preview);
    try {
      set('cover', await uploadImage(file, 1200, 1600));
    } catch (err) {
      set('cover', '');
      toast.error(err instanceof Error ? err.message : 'Không tải được ảnh bìa.');
    } finally {
      URL.revokeObjectURL(preview);
      setUploading(false);
    }
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    void upload(e.dataTransfer.files?.[0]);
  };

  const submit = () => {
    if (!form.title.trim()) { setError('Hãy đặt tên cho sách.'); return; }
    if (uploading) { setError('Ảnh bìa đang tải lên, chờ một chút.'); return; }
    setError('');
    startTransition(async () => {
      const res = await createBookAction(form);
      if (!res.success) { setError(res.error); return; }
      toast.success('Đã tạo sách. Giờ thêm chương đầu tiên.');
      router.push(`/admin/books/${res.id}/chapters`);
    });
  };

  return (
    <form onSubmit={e => { e.preventDefault(); submit(); }} className="pb-24">
      <div className="mb-8 flex items-center gap-3">
        <Link href="/admin/books" aria-label="Về danh sách sách"
          className="rounded-xl p-2 text-zinc-500 transition hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-white/5 dark:hover:text-white">
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <div className="min-w-0 flex-1">
          <h1 className="font-display text-2xl font-bold text-zinc-900 dark:text-white">Sách mới</h1>
          <p className="mt-0.5 text-sm text-zinc-500">Đặt tên, chọn cách viết, rồi thêm chương.</p>
        </div>
        <div className="hidden gap-2 sm:flex">
          <Link href="/admin/books" className="rounded-xl px-4 py-2.5 text-sm font-semibold text-zinc-600 transition hover:bg-zinc-100 dark:text-slate-300 dark:hover:bg-white/5">Huỷ</Link>
          <button type="submit" disabled={pending}
            className="inline-flex items-center gap-2 rounded-xl bg-brand px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-brand/90 disabled:opacity-60">
            {pending && <Loader2 className="h-4 w-4 animate-spin" />}{pending ? 'Đang tạo…' : 'Tạo sách'}
          </button>
        </div>
      </div>

      <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_280px] xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="max-w-2xl space-y-8">
          {error && <p role="alert" className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">{error}</p>}

          <div>
            <label htmlFor="book-title" className={label}>Tên sách <span className="text-rose-500">*</span></label>
            <input id="book-title" autoFocus value={form.title} onChange={e => set('title', e.target.value)}
              placeholder="VD: Xác suất qua ví dụ" className={`${field} py-3 text-base`} />
            <p className="mt-1.5 truncate text-xs text-zinc-400">
              Địa chỉ: <span className="font-mono">/books/{form.slug || 'ten-sach'}</span>
            </p>
          </div>

          <div>
            <label htmlFor="book-desc" className={label}>Mô tả <span className="font-normal text-zinc-400">(không bắt buộc)</span></label>
            <textarea id="book-desc" value={form.description} onChange={e => set('description', e.target.value)} rows={3}
              placeholder="Sách này giúp người đọc làm được gì?" className={`${field} resize-none leading-relaxed`} />
          </div>

          <fieldset>
            <legend className={label}>Cách viết</legend>
            <p className="-mt-1 mb-3 text-xs text-zinc-500">Mọi chương của sách viết cùng một cách. Đổi sau được, trong phần thông tin sách.</p>
            <BookFormatPicker value={form.format} onChange={v => set('format', v)} />
          </fieldset>

          <fieldset>
            <legend className={label}>Ai được đọc</legend>
            <div className="grid gap-2 sm:grid-cols-3">
              {AUDIENCES.map(a => {
                const on = form.audience === a.id;
                return (
                  <button key={a.id} type="button" onClick={() => set('audience', a.id)} aria-pressed={on}
                    className={`flex items-center gap-3 rounded-xl border px-3.5 py-3 text-left transition ${on
                      ? 'border-primary bg-primary/5 ring-1 ring-primary'
                      : 'border-zinc-200 bg-white hover:border-primary/40 dark:border-white/10 dark:bg-white/5'}`}>
                    <a.icon className={`h-4 w-4 shrink-0 ${on ? 'text-primary' : 'text-zinc-400'}`} />
                    <span className="min-w-0">
                      <span className={`block text-sm font-semibold ${on ? 'text-primary' : 'text-zinc-800 dark:text-white'}`}>{a.label}</span>
                      <span className="block truncate text-xs text-zinc-500">{a.hint}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </fieldset>

          <label className="flex cursor-pointer items-center justify-between gap-4 rounded-xl border border-zinc-200 bg-white px-4 py-3.5 dark:border-white/10 dark:bg-white/5">
            <span>
              <span className="block text-sm font-semibold text-zinc-800 dark:text-white">Đăng ngay</span>
              <span className="block text-xs text-zinc-500">Tắt để giữ làm nháp; chỉ quản trị viên thấy cho tới khi đăng.</span>
            </span>
            <input type="checkbox" checked={form.published} onChange={e => set('published', e.target.checked)} className="peer sr-only" />
            <span aria-hidden className="relative h-6 w-11 shrink-0 rounded-full bg-zinc-200 transition peer-checked:bg-emerald-500 peer-focus-visible:ring-2 peer-focus-visible:ring-primary/40 dark:bg-white/10 after:absolute after:left-0.5 after:top-0.5 after:h-5 after:w-5 after:rounded-full after:bg-white after:shadow after:transition peer-checked:after:translate-x-5" />
          </label>

          <button type="submit" disabled={pending}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-brand px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-brand/90 disabled:opacity-60 sm:hidden">
            {pending && <Loader2 className="h-4 w-4 animate-spin" />}{pending ? 'Đang tạo…' : 'Tạo sách'}
          </button>
        </div>

        <aside className="order-first lg:order-none">
          <div className="lg:sticky lg:top-6">
            <p className={label}>Bìa sách</p>
            <input ref={coverRef} type="file" accept="image/*" className="hidden" onChange={e => { void upload(e.target.files?.[0]); e.target.value = ''; }} />
            <div onDragOver={e => { e.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={onDrop}
              className={`group relative mx-auto aspect-[3/4] w-48 overflow-hidden rounded-xl bg-white shadow-[0_1px_2px_rgba(0,0,0,0.06),0_12px_30px_-14px_rgba(0,0,0,0.4)] ring-1 transition sm:w-56 lg:w-full ${dragging ? 'ring-2 ring-primary' : 'ring-black/[0.06] dark:ring-white/10'}`}>
              {form.cover
                ? <Image src={form.cover} alt="Bìa sách" fill sizes="320px" className="object-cover" unoptimized={form.cover.startsWith('blob:')} />
                : <BookCoverPlaceholder title={form.title} format={form.format} />}
              <span aria-hidden className="pointer-events-none absolute inset-y-0 left-0 w-2 bg-gradient-to-r from-black/15 via-black/5 to-transparent" />
              {uploading && (
                <span className="absolute inset-0 flex items-center justify-center bg-white/60 backdrop-blur-sm dark:bg-black/50">
                  <Loader2 className="h-6 w-6 animate-spin text-primary" />
                </span>
              )}
              {dragging && <span className="absolute inset-0 flex items-center justify-center bg-primary/10 text-sm font-semibold text-primary">Thả ảnh vào đây</span>}
            </div>

            <div className="mx-auto mt-3 flex w-48 gap-2 sm:w-56 lg:w-full">
              <button type="button" onClick={() => coverRef.current?.click()} disabled={uploading}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs font-semibold text-zinc-700 transition hover:border-primary/40 hover:text-primary disabled:opacity-50 dark:border-white/10 dark:bg-white/5 dark:text-slate-200">
                <ImagePlus className="h-3.5 w-3.5" /> {form.cover ? 'Đổi ảnh' : 'Tải ảnh lên'}
              </button>
              {form.cover ? (
                <button type="button" onClick={() => set('cover', '')} disabled={uploading} aria-label="Bỏ ảnh bìa" title="Bỏ ảnh bìa"
                  className="rounded-lg border border-zinc-200 bg-white px-2.5 text-zinc-500 transition hover:border-rose-300 hover:text-rose-600 dark:border-white/10 dark:bg-white/5">
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              ) : (
                <button type="button" onClick={() => setLinkOpen(o => !o)} aria-expanded={linkOpen} aria-label="Dán link ảnh" title="Dán link ảnh"
                  className="rounded-lg border border-zinc-200 bg-white px-2.5 text-zinc-500 transition hover:border-primary/40 hover:text-primary dark:border-white/10 dark:bg-white/5">
                  <LinkIcon className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
            {linkOpen && !form.cover && (
              <input type="url" autoFocus placeholder="https://… (link ảnh)" aria-label="Link ảnh bìa"
                onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); const v = e.currentTarget.value.trim(); if (/^https:\/\//.test(v)) { set('cover', v); setLinkOpen(false); } } }}
                onBlur={e => { const v = e.currentTarget.value.trim(); if (/^https:\/\//.test(v)) { set('cover', v); setLinkOpen(false); } }}
                className={`${field} mx-auto mt-2 block w-48 text-xs sm:w-56 lg:w-full`} />
            )}
            <p className="mx-auto mt-3 w-48 text-xs leading-relaxed text-zinc-400 sm:w-56 lg:w-full">
              Không có ảnh bìa thì Lenote dùng trang đầu của chương đầu. Ảnh dọc 3:4 là đẹp nhất.
            </p>
          </div>
        </aside>
      </div>
    </form>
  );
}
