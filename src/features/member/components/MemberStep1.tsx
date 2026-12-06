'use client';

import React, { useRef, useState, useEffect } from 'react';
import { ImagePlus, ArrowRight, Tag, Hash, X, Link as LinkIcon, Plus, Loader2, Pencil } from 'lucide-react';
import { toast } from 'sonner';
import ImagePositionPicker from '@/components/shared/editor/ImagePositionPicker';
import { getTagsAction } from '@/features/admin/actions/article';
import { uploadImage } from '@/lib/compress-image';
import type { TopicItem } from '@/features/admin/actions/topic';
import TopicSelector from '@/components/shared/editor/TopicSelector';
import SeriesPicker from './SeriesPicker';

interface Step1Props {
  title: string; setTitle: (v: string) => void;
  slug: string; setSlug: (v: string) => void;
  topicId: string; setTopicId: (v: string) => void;
  tags: string[]; setTags: (v: string[]) => void;
  summary: string; setSummary: (v: string) => void;
  overview: string; setOverview: (v: string) => void;
  objectives: string; setObjectives: (v: string) => void;
  cover: string; setCover: (v: string) => void;
  coverPosition: string; setCoverPosition: (v: string) => void;
  thumbnail: string; setThumbnail: (v: string) => void;
  thumbnailPosition: string; setThumbnailPosition: (v: string) => void;
  seriesId: string | null; setSeriesId: (v: string | null) => void;
  topics: TopicItem[];
  onNext: () => void;
}

export default function MemberStep1({
  title, setTitle, slug, setSlug, topicId, setTopicId, tags, setTags, summary, setSummary, overview, setOverview, objectives, setObjectives,
  cover, setCover, coverPosition, setCoverPosition, thumbnail, setThumbnail, thumbnailPosition, setThumbnailPosition, 
  seriesId, setSeriesId, topics, onNext
}: Step1Props) {
  const coverRef = useRef<HTMLInputElement>(null);
  const thumbRef = useRef<HTMLInputElement>(null);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [uploadingThumb, setUploadingThumb] = useState(false);
  const [tagInput, setTagInput] = useState('');
  const [allTags, setAllTags] = useState<string[]>([]);
  const [showSuggest, setShowSuggest] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const tagInputRef = useRef<HTMLInputElement>(null);
  const suggestRef = useRef<HTMLDivElement>(null);
  
  useEffect(() => {
    getTagsAction().then(setAllTags);
  }, []);

  const suggestions = tagInput.trim()
    ? allTags.filter(t => t.toLowerCase().includes(tagInput.toLowerCase()) && !tags.includes(t))
    : allTags.filter(t => !tags.includes(t));

  const toSlug = (text: string) => text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/[^a-z0-9\s-]/g, '').replace(/\s+/g, '-').trim();

  const handleTitleChange = (v: string) => {
    setTitle(v);
    setSlug(toSlug(v));
  };

  const uploadCover = async (file: File) => {
    setUploadingCover(true);
    try {
      const url = await uploadImage(file, 1920, 1080);
      setCover(url);
    } catch (err) {
      console.error(err);
      toast.error(err instanceof Error && err.message ? err.message : 'Lỗi khi tải ảnh bìa');
    } finally { setUploadingCover(false); }
  };

  const uploadThumb = async (file: File) => {
    setUploadingThumb(true);
    try {
      const url = await uploadImage(file, 800, 600);
      setThumbnail(url);
    } catch (err) {
      console.error(err);
      toast.error(err instanceof Error && err.message ? err.message : 'Lỗi khi tải ảnh nhỏ');
    } finally { setUploadingThumb(false); }
  };

  const addTag = (name: string) => {
    const val = name.trim();
    if (val && !tags.includes(val)) setTags([...tags, val]);
    setTagInput('');
    setShowSuggest(false);
    setActiveIndex(-1);
    tagInputRef.current?.focus();
  };

  const handleTagKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex(i => Math.min(i + 1, suggestions.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex(i => Math.max(i - 1, -1));
    } else if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      if (activeIndex >= 0 && suggestions[activeIndex]) {
        addTag(suggestions[activeIndex]);
      } else if (tagInput.trim()) {
        addTag(tagInput);
      }
    } else if (e.key === 'Escape') {
      setShowSuggest(false);
      setActiveIndex(-1);
    } else if (e.key === 'Backspace' && tagInput === '' && tags.length > 0) {
      setTags(tags.slice(0, -1));
    }
  };

  const slugRef = useRef<HTMLInputElement>(null);

  return (
    <div className="w-full bg-transparent">
      <div className="max-w-4xl mx-auto space-y-6 pb-20">

        {/* Title and link: the first thing a writer fills in. */}
        <section className="px-1 pb-2">
          <textarea
            value={title}
            onChange={e => handleTitleChange(e.target.value)}
            placeholder="Tiêu đề bài viết"
            aria-label="Tiêu đề bài viết"
            rows={1}
            className="w-full resize-none border-none bg-transparent p-0 py-1 text-3xl font-semibold leading-tight tracking-tight text-zinc-900 outline-none [field-sizing:content] placeholder:text-zinc-300 md:text-[2.75rem] dark:text-white dark:placeholder:text-white/15"
            onInput={(e) => {
              const target = e.target as HTMLTextAreaElement;
              target.style.height = 'auto';
              target.style.height = `${target.scrollHeight}px`;
            }}
          />
          <label className="group mt-3 inline-flex max-w-full cursor-text items-center gap-1.5 rounded-full bg-white/70 px-3 py-1.5 text-xs text-zinc-500 ring-1 ring-zinc-200 transition focus-within:ring-2 focus-within:ring-primary/40 hover:ring-zinc-300 dark:bg-white/[0.04] dark:ring-white/10"
            title="Đường dẫn của bài, tự tạo từ tiêu đề. Bấm để sửa.">
            <LinkIcon className="h-3.5 w-3.5 shrink-0" />
            <span className="shrink-0">lenote.dev/article/</span>
            <input
              ref={slugRef}
              value={slug}
              onChange={e => setSlug(e.target.value)}
              placeholder="duong-dan"
              aria-label="Đường dẫn bài viết"
              className="min-w-[4ch] bg-transparent p-0 font-mono font-semibold text-primary outline-none placeholder:text-zinc-300"
              style={{ width: `${Math.max(slug.length, 9) + 1}ch` }}
            />
            <Pencil className="h-3 w-3 shrink-0 opacity-0 transition-opacity group-hover:opacity-60" />
          </label>
        </section>

        {/* Images */}
        <Card title="Ảnh" hint="Ảnh bìa nằm ở đầu bài; ảnh nhỏ hiện trên thẻ bài trong danh sách. Kéo trên ảnh để chọn phần được giữ lại khi cắt.">
          <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,1fr)] items-start gap-3 sm:gap-5">
            <Field label="Ảnh bìa" aside="16:9">
              {cover ? (
                <ImagePositionPicker src={cover} position={coverPosition} onChange={setCoverPosition} aspectClass="aspect-video"
                  onClear={() => setCover('')} onUpload={() => coverRef.current?.click()} />
              ) : (
                <DropZone aspect="aspect-video" label="Tải ảnh bìa" busy={uploadingCover} onPick={() => coverRef.current?.click()} onFile={uploadCover} />
              )}
              <input ref={coverRef} type="file" className="hidden" accept="image/*"
                onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) uploadCover(f); }} />
            </Field>
            <Field label="Ảnh nhỏ" aside="4:3">
              {thumbnail ? (
                <ImagePositionPicker src={thumbnail} position={thumbnailPosition} onChange={setThumbnailPosition} aspectClass="aspect-[4/3]"
                  onClear={() => setThumbnail('')} onUpload={() => thumbRef.current?.click()} />
              ) : (
                <DropZone aspect="aspect-[4/3]" label="Tải ảnh nhỏ" busy={uploadingThumb} onPick={() => thumbRef.current?.click()} onFile={uploadThumb} small />
              )}
              <input ref={thumbRef} type="file" className="hidden" accept="image/*"
                onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) uploadThumb(f); }} />
            </Field>
          </div>
        </Card>

        {/* Where the article belongs */}
        <Card title="Phân loại" hint="Giúp người đọc tìm thấy bài và đọc tiếp các bài liên quan.">
          <div className="space-y-6">
            <Field label="Chủ đề chính" required>
              <TopicSelector topics={topics} selectedId={topicId} onSelect={setTopicId} className="w-full" />
            </Field>

            <Field label="Từ khoá" aside="Enter hoặc dấu phẩy để thêm">
              <div className="relative">
                <div
                  className={`${CONTROL} flex min-h-12 cursor-text flex-wrap items-center gap-1.5 px-2.5 py-2`}
                  onClick={() => tagInputRef.current?.focus()}
                >
                  {tags.map(tag => (
                    <span key={tag} className="inline-flex items-center gap-1 rounded-lg bg-zinc-100 py-1 pl-2.5 pr-1 text-[13px] font-medium text-zinc-700 dark:bg-white/10 dark:text-slate-200">
                      <Hash className="h-3 w-3 text-zinc-400" />
                      {tag}
                      <button type="button" aria-label={`Bỏ từ khoá ${tag}`} onClick={(e) => { e.stopPropagation(); setTags(tags.filter(t => t !== tag)); }}
                        className="grid h-5 w-5 place-items-center rounded-md text-zinc-400 transition-colors hover:bg-rose-500/10 hover:text-rose-500">
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                  <input
                    ref={tagInputRef}
                    value={tagInput}
                    onChange={e => { setTagInput(e.target.value); setShowSuggest(true); setActiveIndex(-1); }}
                    onFocus={() => setShowSuggest(true)}
                    onBlur={() => setTimeout(() => setShowSuggest(false), 200)}
                    onKeyDown={handleTagKeyDown}
                    placeholder={tags.length === 0 ? 'Ví dụ: nextjs, revit, bim…' : 'Thêm…'}
                    aria-label="Thêm từ khoá"
                    className="min-w-[120px] flex-1 border-none bg-transparent px-1.5 text-sm text-zinc-800 outline-none placeholder:text-zinc-400 dark:text-slate-100"
                  />
                </div>

                {/* Suggestions */}
                {showSuggest && (
                  <div
                    ref={suggestRef}
                    className="absolute left-0 right-0 top-full z-50 mt-2 max-h-60 overflow-hidden overflow-y-auto rounded-2xl border border-zinc-200 bg-white shadow-2xl animate-in fade-in slide-in-from-top-2 duration-200 dark:border-white/10 dark:bg-slate-900"
                  >
                    {suggestions.length > 0 && (
                      <div className="p-1.5">
                        {suggestions.map((t, i) => (
                          <button
                            key={t}
                            type="button"
                            onMouseDown={() => addTag(t)}
                            className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm transition-colors ${
                              i === activeIndex
                                ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-900'
                                : 'text-zinc-700 hover:bg-zinc-100 dark:text-slate-200 dark:hover:bg-white/5'
                            }`}
                          >
                            <Hash className="h-3.5 w-3.5 shrink-0 opacity-40" />
                            {t}
                          </button>
                        ))}
                      </div>
                    )}

                    {tagInput.trim() && !allTags.some(t => t.toLowerCase() === tagInput.trim().toLowerCase()) && (
                      <div className="border-t border-zinc-100 p-1.5 dark:border-white/5">
                        <button
                          type="button"
                          onMouseDown={() => addTag(tagInput)}
                          className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm font-medium text-primary transition-colors hover:bg-primary/5"
                        >
                          <Plus className="h-3.5 w-3.5 shrink-0" />
                          Tạo từ khoá “{tagInput.trim()}”
                        </button>
                      </div>
                    )}

                    {suggestions.length === 0 && !tagInput.trim() && (
                      <div className="p-6 text-center">
                        <Tag className="mx-auto mb-2 h-7 w-7 text-zinc-200 dark:text-white/10" />
                        <p className="text-xs text-zinc-500">Gõ để tìm hoặc tạo từ khoá mới</p>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </Field>

            <SeriesPicker value={seriesId} onChange={setSeriesId} />
          </div>
        </Card>

        {/* Summary */}
        <Card title="Tóm tắt" hint="Một hai câu hiện dưới tiêu đề, trên thẻ bài và khi chia sẻ link."
          aside={<span className={`text-xs tabular-nums ${summary.length >= 280 ? 'font-medium text-rose-500' : 'text-zinc-400'}`}>{summary.length}/300</span>}>
          <textarea
            value={summary}
            onChange={e => setSummary(e.target.value.slice(0, 300))}
            placeholder="Bài này giúp người đọc…"
            aria-label="Tóm tắt bài viết"
            rows={3}
            maxLength={300}
            className={`${CONTROL} block w-full resize-none px-4 py-3 text-[15px] leading-relaxed text-zinc-800 outline-none placeholder:text-zinc-400 dark:text-slate-100`}
          />
        </Card>

        {/* What the reader sees before the body */}
        <Card title="Mở đầu bài" hint="Hiện ở đầu bài, ngay trước nội dung. Có thể để trống và điền sau.">
          <div className="space-y-5">
            <Field label="Tổng quan" aside="tuỳ chọn">
              <textarea
                value={overview}
                onChange={e => setOverview(e.target.value)}
                placeholder="Bài viết nói về điều gì, vì sao đáng đọc…"
                aria-label="Tổng quan bài viết"
                rows={3}
                className={`${CONTROL} block w-full resize-none px-4 py-3 text-[15px] leading-relaxed text-zinc-800 outline-none [field-sizing:content] min-h-[5.5rem] placeholder:text-zinc-400 dark:text-slate-100`}
              />
            </Field>
            <Field label="Mục tiêu" aside="mỗi dòng một ý">
              <textarea
                value={objectives}
                onChange={e => setObjectives(e.target.value)}
                placeholder={'Hiểu được kiến trúc X\nTự dựng được Y trong 10 phút'}
                aria-label="Mục tiêu bài viết: người đọc sẽ học được gì"
                rows={3}
                className={`${CONTROL} block w-full resize-none px-4 py-3 text-[15px] leading-relaxed text-zinc-800 outline-none [field-sizing:content] min-h-[5.5rem] placeholder:text-zinc-400 dark:text-slate-100`}
              />
            </Field>
          </div>
        </Card>

        <div className="flex justify-end pt-4">
          <button
            type="button"
            onClick={onNext}
            className="inline-flex h-12 items-center gap-2 rounded-full bg-zinc-900 px-7 text-sm font-semibold text-white shadow-lg shadow-zinc-900/10 transition-all hover:opacity-90 active:scale-[0.98] dark:bg-white dark:text-zinc-900"
          >
            Tiếp theo: Viết nội dung <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}

/** The look shared by every input on this step. */
const CONTROL = 'rounded-2xl border border-zinc-200 bg-white transition-all focus-within:border-primary/60 focus-within:ring-4 focus-within:ring-primary/10 hover:border-zinc-300 dark:border-white/10 dark:bg-white/[0.04] dark:hover:border-white/20';

/** A group of fields on a white card, with a title and one line of help. */
function Card({ title, hint, aside, children }: { title: string; hint?: string; aside?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="rounded-3xl bg-white/80 p-5 shadow-sm ring-1 ring-zinc-200/80 md:p-7 dark:bg-white/[0.03] dark:ring-white/10">
      <div className="mb-5 flex items-start justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-zinc-900 dark:text-white">{title}</h2>
          {hint && <p className="mt-0.5 text-[13px] leading-relaxed text-zinc-500">{hint}</p>}
        </div>
        {aside && <div className="shrink-0 pt-1">{aside}</div>}
      </div>
      {children}
    </section>
  );
}

/** A label above a control, with an optional note on the right. */
function Field({ label, aside, required, children }: { label: string; aside?: string; required?: boolean; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <span className="text-[13px] font-medium text-zinc-700 dark:text-slate-200">
          {label}{required && <span className="ml-0.5 text-rose-500" aria-hidden>*</span>}
        </span>
        {aside && <span className="text-xs text-zinc-400">{aside}</span>}
      </div>
      {children}
    </div>
  );
}

/** An empty image slot: click to pick a file, or drop one on it. */
function DropZone({ aspect, label, busy, onPick, onFile, small }: {
  aspect: string; label: string; busy: boolean; onPick: () => void; onFile: (f: File) => void; small?: boolean;
}) {
  const [over, setOver] = useState(false);
  return (
    <button
      type="button"
      onClick={onPick}
      disabled={busy}
      onDragOver={e => { e.preventDefault(); setOver(true); }}
      onDragLeave={() => setOver(false)}
      onDrop={e => {
        e.preventDefault(); setOver(false);
        const f = Array.from(e.dataTransfer.files).find(x => x.type.startsWith('image/'));
        if (f) onFile(f);
      }}
      className={`group flex w-full ${aspect} flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed px-4 text-center transition-all ${
        over ? 'border-primary bg-primary/5' : 'border-zinc-200 bg-zinc-50/60 hover:border-primary/50 hover:bg-primary/[0.03] dark:border-white/10 dark:bg-white/[0.02]'
      }`}
    >
      <span className={`grid place-items-center rounded-full bg-white shadow-sm ring-1 ring-zinc-200 transition-colors group-hover:text-primary dark:bg-white/10 dark:ring-white/10 ${small ? 'h-10 w-10' : 'h-12 w-12'} ${over ? 'text-primary' : 'text-zinc-400'}`}>
        {busy ? <Loader2 className="h-5 w-5 animate-spin text-primary" /> : <ImagePlus className="h-5 w-5" />}
      </span>
      <span className="text-sm font-medium text-zinc-700 group-hover:text-primary dark:text-slate-200">{busy ? 'Đang tải…' : label}</span>
      {!small && <span className="text-xs text-zinc-400">Kéo thả ảnh vào đây hoặc bấm để chọn</span>}
    </button>
  );
}
