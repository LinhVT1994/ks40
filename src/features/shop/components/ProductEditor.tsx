'use client';

import { useRef, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ExternalLink, Eye, FileArchive, ImagePlus, Loader2, PackagePlus, Pencil, Rocket, Save, Trash2, Upload, X } from 'lucide-react';
import { toast } from 'sonner';
import MarkdownViewer from '@/components/shared/MarkdownViewer';
import { uploadImage } from '@/lib/compress-image';
import { Dialog, FieldLabel, Select, fieldClass } from '@/features/consultations/components/dialog-ui';
import { formatVnd } from '@/features/consultations/lib/payment';
import { platformFee } from '@/features/consultations/lib/packages';
import { deleteProductAction, deleteProductFileAction, publishReleaseAction, saveProductAction, setProductPublishedAction, type EditableProduct } from '../actions/products';
import { FALLBACK_CATEGORY_LABEL, FILE_MAX_BYTES, MAX_FILES, RELEASE_NOTES_MAX, SUMMARY_MAX, TITLE_MAX, TRIAL_DAYS_MAX, formatBytes, publishBlocker, suggestNextVersion, type CategoryOption, type ProductInput } from '../lib/product';
import { ProductCover } from './ProductCard';
import { cn } from '@/lib/utils';

const PRICE_PRESETS = [0, 99_000, 199_000, 499_000, 999_000];
const short = (v: number) => (v === 0 ? 'Miễn phí' : v >= 1_000_000 ? `${v / 1_000_000}tr` : `${v / 1000}k`);
const EMPTY: ProductInput = { title: '', summary: '', description: '', category: '', price: 0, fullPrice: null, trialDays: null, coverImage: null, version: '', installGuide: '', privateLink: '' };

/** Markdown textarea with a preview toggle. */
function MarkdownField({ id, label, hint, value, onChange, rows, placeholder }: { id: string; label: string; hint?: string; value: string; onChange: (v: string) => void; rows: number; placeholder: string }) {
  const [preview, setPreview] = useState(false);
  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <FieldLabel htmlFor={id} hint={hint}>{label}</FieldLabel>
        <button type="button" onClick={() => setPreview(v => !v)} className="mb-1.5 inline-flex items-center gap-1 text-[11px] font-semibold text-primary hover:underline">
          {preview ? <><Pencil className="w-3 h-3" /> Soạn</> : <><Eye className="w-3 h-3" /> Xem trước</>}
        </button>
      </div>
      {preview ? (
        <div className="min-h-24 rounded-lg border border-zinc-200 dark:border-white/10 px-4 py-3">
          {value.trim() ? <MarkdownViewer content={value} compact leftAlign variant="note" /> : <p className="text-sm text-zinc-400">Chưa có nội dung.</p>}
        </div>
      ) : (
        <textarea id={id} rows={rows} value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder}
          className={cn(fieldClass, 'h-auto py-2.5 font-mono text-[13px] leading-relaxed resize-y')} />
      )}
    </div>
  );
}

/** New version: the current files, guide and link become release X, and every buyer is told. */
function ReleaseDialog({ current, files, buyers, tiered, onClose, onRelease }: {
  current: string; files: { id: string; name: string }[]; buyers: number; tiered: boolean;
  onClose: () => void; onRelease: (version: string, notes: string) => Promise<boolean>;
}) {
  const [version, setVersion] = useState(suggestNextVersion(current));
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true);
    if (!(await onRelease(version, notes))) setBusy(false);
  };
  return (
    <Dialog titleId="release" title="Phát hành bản mới" icon={<PackagePlus />} onClose={onClose}
      footer={<>
        <button type="button" onClick={onClose} className="h-9 px-3 rounded-lg text-sm font-medium text-zinc-600 dark:text-slate-300 hover:bg-zinc-100 dark:hover:bg-white/5">Hủy</button>
        <button type="button" onClick={submit} disabled={busy || !version.trim() || notes.trim().length < 5} className="ui-button disabled:opacity-50">
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <PackagePlus className="w-4 h-4" />} Phát hành
        </button>
      </>}>
      <div className="space-y-4">
        <div>
          <FieldLabel htmlFor="r-version" hint={current ? `(hiện tại ${current})` : undefined}>Phiên bản</FieldLabel>
          <input id="r-version" value={version} maxLength={20} onChange={e => setVersion(e.target.value)} placeholder="1.1.0" className={fieldClass} autoFocus />
        </div>
        <div>
          <FieldLabel htmlFor="r-notes" hint={`${notes.length}/${RELEASE_NOTES_MAX}`}>Có gì mới</FieldLabel>
          <textarea id="r-notes" rows={6} value={notes} maxLength={RELEASE_NOTES_MAX} onChange={e => setNotes(e.target.value)}
            placeholder={'- Hỗ trợ Revit 2025\n- Sửa lỗi kết nối khi mở nhiều dự án'} className={cn(fieldClass, 'h-auto py-2.5 text-sm leading-relaxed resize-y')} />
        </div>
        <div className="rounded-lg bg-zinc-50 dark:bg-white/5 px-3 py-2.5 text-xs text-zinc-600 dark:text-slate-400 space-y-1.5">
          <p>Bản này gồm {files.length > 0 ? <strong className="text-zinc-700 dark:text-slate-200">{files.map(f => f.name).join(', ')}</strong> : 'không có file'}, cùng hướng dẫn và link riêng đang lưu. Muốn thay file, hãy đóng hộp thoại này và cập nhật mục File tải về trước.</p>
          <p>{buyers > 0 ? <><strong className="text-zinc-700 dark:text-slate-200">{buyers} người {tiered ? 'mua gói Full' : 'đã mua'}</strong> sẽ nhận thông báo và email. Họ vẫn tải được các bản cũ.</> : `Chưa có ai ${tiered ? 'mua gói Full' : 'mua'}, nên chưa có ai nhận thông báo.`}{tiered && ' Người mua gói Thường thấy ghi chú nhưng cần nâng lên Full để tải.'}</p>
        </div>
      </div>
    </Dialog>
  );
}

/** Create or edit a product: details, cover, private delivery (files, guide, link) and publishing. */
export default function ProductEditor({ initial, paymentReady, feePercent, categories }: { initial: EditableProduct | null; paymentReady: boolean; feePercent: number; categories: CategoryOption[] }) {
  const router = useRouter();
  const [draft, setDraft] = useState<ProductInput>(initial ?? { ...EMPTY, category: categories[0]?.slug ?? '' });
  const categoryLabel = categories.find(c => c.slug === draft.category)?.label ?? FALLBACK_CATEGORY_LABEL;
  const [files, setFiles] = useState(initial?.files ?? []);
  const [status, setStatus] = useState(initial?.status ?? 'DRAFT');
  const [upload, setUpload] = useState<{ name: string; progress: number } | null>(null);
  const [coverBusy, setCoverBusy] = useState(false);
  const [releasing, setReleasing] = useState(false);
  const releases = initial?.releases ?? [];
  const [isPending, startTransition] = useTransition();
  const fileInput = useRef<HTMLInputElement>(null);
  const coverInput = useRef<HTMLInputElement>(null);
  const set = <K extends keyof ProductInput>(k: K, v: ProductInput[K]) => setDraft(d => ({ ...d, [k]: v }));
  const id = initial?.id ?? null;
  const fee = platformFee(draft.price, feePercent);
  const canPrice = paymentReady || draft.price > 0;
  const blocker = publishBlocker({ ...draft, files: files.length, installGuide: draft.installGuide || null, privateLink: draft.privateLink || null }, paymentReady);

  const save = () => startTransition(async () => {
    const res = await saveProductAction(id, draft);
    if (!res.success) { toast.error(res.error); return; }
    toast.success(id ? 'Đã lưu sản phẩm' : 'Đã tạo sản phẩm. Thêm file rồi đăng bán nhé.');
    if (!id) router.replace(`/shop/manage/${res.id}`);
    else router.refresh();
  });

  const publish = (published: boolean) => startTransition(async () => {
    // Save pending edits first so what's published is what's on screen.
    const saved = await saveProductAction(id, draft);
    if (!saved.success) { toast.error(saved.error); return; }
    const res = await setProductPublishedAction(id!, published);
    if (!res.success) { toast.error(res.error); return; }
    setStatus(published ? 'PUBLISHED' : 'DRAFT');
    toast.success(published ? 'Sản phẩm đã lên cửa hàng' : 'Đã chuyển về bản nháp');
    router.refresh();
  });

  const release = async (version: string, notes: string) => {
    // Unsaved edits to the guide or link would otherwise be left out of the release.
    const saved = await saveProductAction(id, draft);
    if (!saved.success) { toast.error(saved.error); return false; }
    const res = await publishReleaseAction(id!, { version, notes });
    if (!res.success) { toast.error(res.error); return false; }
    set('version', res.version);
    setReleasing(false);
    toast.success(res.notified > 0 ? `Đã phát hành ${res.version} và báo cho ${res.notified} người mua` : `Đã phát hành ${res.version}`);
    router.refresh();
    return true;
  };

  const remove = () => {
    if (!confirm('Xóa sản phẩm này? Không thể hoàn tác.')) return;
    startTransition(async () => {
      const res = await deleteProductAction(id!);
      if (!res.success) { toast.error(res.error); return; }
      toast.success('Đã xóa sản phẩm');
      router.replace('/shop/manage');
    });
  };

  const onCover = async (file: File | undefined) => {
    if (!file) return;
    setCoverBusy(true);
    try {
      set('coverImage', await uploadImage(file, 1600, 900));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Tải ảnh thất bại');
    } finally {
      setCoverBusy(false);
    }
  };

  /** XHR rather than fetch, for upload progress on large archives. */
  const onFile = (file: File | undefined) => {
    if (!file || !id) return;
    if (file.size > FILE_MAX_BYTES) { toast.error(`File quá lớn (tối đa ${formatBytes(FILE_MAX_BYTES)})`); return; }
    const form = new FormData();
    form.append('productId', id);
    form.append('file', file);
    const xhr = new XMLHttpRequest();
    setUpload({ name: file.name, progress: 0 });
    xhr.upload.onprogress = e => e.lengthComputable && setUpload({ name: file.name, progress: Math.round((e.loaded / e.total) * 100) });
    xhr.onload = () => {
      setUpload(null);
      let body: { id?: string; name?: string; size?: number; error?: string } = {};
      try { body = JSON.parse(xhr.responseText); } catch { /* not JSON */ }
      if (xhr.status !== 200 || !body.id) { toast.error(body.error ?? 'Tải file thất bại'); return; }
      setFiles(fs => [...fs, { id: body.id!, name: body.name!, size: body.size! }]);
      toast.success(`Đã thêm ${body.name}`);
    };
    xhr.onerror = () => { setUpload(null); toast.error('Mất kết nối khi tải file'); };
    xhr.open('POST', '/api/shop/files');
    xhr.send(form);
  };

  const removeFile = (fileId: string, name: string) => {
    if (!confirm(releases.length > 0
      ? `Bỏ “${name}” khỏi bản hiện tại? Nếu file đã nằm trong một bản phát hành, người mua vẫn tải được trong lịch sử phiên bản.`
      : `Xóa file “${name}”? Người đã mua sẽ không tải được file này nữa.`)) return;
    startTransition(async () => {
      const res = await deleteProductFileAction(fileId);
      if (!res.success) { toast.error(res.error); return; }
      setFiles(fs => fs.filter(f => f.id !== fileId));
    });
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_300px] items-start">
      <div className="space-y-6 min-w-0">
        <section className="ui-panel p-5 space-y-4">
          <h2 className="text-sm font-semibold text-zinc-800 dark:text-white">Thông tin sản phẩm</h2>
          <div>
            <FieldLabel htmlFor="p-title">Tên sản phẩm</FieldLabel>
            <input id="p-title" value={draft.title} maxLength={TITLE_MAX} onChange={e => set('title', e.target.value)} placeholder="Ví dụ: Revit MCP Server" className={fieldClass} />
          </div>
          <div>
            <FieldLabel htmlFor="p-summary" hint={`${draft.summary.length}/${SUMMARY_MAX}`}>Mô tả ngắn</FieldLabel>
            <input id="p-summary" value={draft.summary} maxLength={SUMMARY_MAX} onChange={e => set('summary', e.target.value)} placeholder="Một câu nói sản phẩm giúp được gì" className={fieldClass} />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <FieldLabel htmlFor="p-category">Danh mục</FieldLabel>
              <Select id="p-category" value={draft.category} onChange={e => set('category', e.target.value)}>
                {categories.map(c => <option key={c.slug} value={c.slug}>{c.label}</option>)}
              </Select>
            </div>
            <div>
              <FieldLabel htmlFor="p-version" hint={releases.length > 0 ? '(đổi bằng Phát hành bản mới)' : '(không bắt buộc)'}>Phiên bản</FieldLabel>
              <input id="p-version" value={draft.version} maxLength={20} onChange={e => set('version', e.target.value)} placeholder="1.0.0" readOnly={releases.length > 0}
                className={cn(fieldClass, releases.length > 0 && 'bg-zinc-50 text-zinc-500 dark:bg-white/5')} />
            </div>
          </div>
          <MarkdownField id="p-desc" label="Mô tả chi tiết" hint="(markdown, ai cũng thấy)" rows={10} value={draft.description} onChange={v => set('description', v)}
            placeholder={'## Tính năng\n- Kết nối Claude với Revit\n- …\n\n## Yêu cầu\n- Revit 2024+'} />
        </section>

        <section className="ui-panel p-5 space-y-4">
          <div>
            <h2 className="text-sm font-semibold text-zinc-800 dark:text-white">Người mua nhận được</h2>
            <p className="text-xs text-zinc-500 mt-0.5">Chỉ người đã mua (và bạn) mới thấy phần này. Cần ít nhất một file, hướng dẫn hoặc link riêng.</p>
          </div>

          <div>
            <FieldLabel hint={id && (initial?.buyers ?? 0) > 0 ? '· thay file xong, bấm Phát hành bản mới để báo người mua' : undefined}>File tải về</FieldLabel>
            {draft.fullPrice !== null && <p className="mb-2 text-[11px] text-zinc-500">Người mua gói Thường giữ các file có lúc họ mua. File thêm sau đó chỉ gói Full tải được.</p>}
            {!id ? (
              <p className="text-[11px] rounded-lg px-3 py-2 bg-zinc-50 text-zinc-600 dark:bg-white/5 dark:text-slate-400">Lưu sản phẩm trước để thêm file.</p>
            ) : (
              <>
                {files.length > 0 && (
                  <ul className="mb-2 divide-y divide-zinc-100 dark:divide-white/5 rounded-lg border border-zinc-200 dark:border-white/10">
                    {files.map(f => (
                      <li key={f.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                        <span className="flex min-w-0 items-center gap-2"><FileArchive className="w-4 h-4 text-zinc-400 shrink-0" /> <span className="truncate">{f.name}</span> <span className="shrink-0 text-xs text-zinc-500">{formatBytes(f.size)}</span></span>
                        <span className="flex shrink-0 items-center gap-1">
                          <a href={`/api/download/product/${f.id}`} className="h-7 px-2 inline-flex items-center rounded-md text-xs text-zinc-500 hover:text-primary">Tải</a>
                          <button type="button" onClick={() => removeFile(f.id, f.name)} aria-label={`Xóa ${f.name}`} className="w-7 h-7 inline-flex items-center justify-center rounded-md text-zinc-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10"><X className="w-3.5 h-3.5" /></button>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
                {upload ? (
                  <div className="rounded-lg border border-zinc-200 dark:border-white/10 px-3 py-2.5">
                    <p className="flex justify-between text-xs"><span className="truncate">{upload.name}</span><span className="tabular-nums text-zinc-500">{upload.progress}%</span></p>
                    <div className="mt-1.5 h-1.5 rounded-full bg-zinc-100 dark:bg-white/10 overflow-hidden"><div className="h-full bg-brand transition-[width]" style={{ width: `${upload.progress}%` }} /></div>
                  </div>
                ) : files.length < MAX_FILES && (
                  <button type="button" onClick={() => fileInput.current?.click()} className="w-full rounded-lg border border-dashed border-primary/40 bg-primary/[0.03] px-3 py-3 text-xs font-semibold text-primary hover:bg-primary/[0.06] inline-flex items-center justify-center gap-1.5">
                    <Upload className="w-3.5 h-3.5" /> Thêm file (.zip, .pdf, .md, .dll… tối đa {formatBytes(FILE_MAX_BYTES)})
                  </button>
                )}
                <input ref={fileInput} type="file" className="hidden" onChange={e => { onFile(e.target.files?.[0]); e.target.value = ''; }} />
              </>
            )}
          </div>

          <MarkdownField id="p-guide" label="Hướng dẫn cài đặt" hint="(markdown)" rows={8} value={draft.installGuide} onChange={v => set('installGuide', v)}
            placeholder={'1. Giải nén file\n2. Thêm vào cấu hình Claude:\n```json\n{ "mcpServers": { … } }\n```'} />

          <div>
            <FieldLabel htmlFor="p-link" hint={draft.fullPrice !== null ? '(chỉ gói Full thấy)' : '(không bắt buộc)'}>Link riêng</FieldLabel>
            <input id="p-link" type="url" value={draft.privateLink} onChange={e => set('privateLink', e.target.value)} placeholder="https://github.com/… (repo private, trang cài đặt…)" className={fieldClass} />
          </div>
        </section>
      </div>

      <aside className="space-y-4 lg:sticky lg:top-24">
        <section className="ui-panel p-5 space-y-4">
          <div className="flex items-center justify-between">
            <span className={cn('text-[10px] font-bold uppercase tracking-wider px-2 py-1 rounded-md',
              status === 'PUBLISHED' ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400' : status === 'HIDDEN' ? 'bg-rose-50 text-rose-700' : 'bg-zinc-100 text-zinc-600 dark:bg-white/5')}>
              {status === 'PUBLISHED' ? 'Đang bán' : status === 'HIDDEN' ? 'Bị ẩn bởi quản trị viên' : 'Bản nháp'}
            </span>
            {initial && <Link href={`/shop/${initial.slug}`} className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline">Xem trang <ExternalLink className="w-3 h-3" /></Link>}
          </div>

          <div>
            <FieldLabel htmlFor="p-price">Giá</FieldLabel>
            {canPrice ? (
              <>
                <div className="relative">
                  <input id="p-price" inputMode="numeric" value={draft.price ? draft.price.toLocaleString('vi-VN') : ''} placeholder="0 — miễn phí"
                    onChange={e => set('price', Math.min(50_000_000, Number(e.target.value.replace(/\D/g, '')) || 0))}
                    className={cn(fieldClass, 'pr-10 tabular-nums font-semibold')} />
                  <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-zinc-400">đ</span>
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {PRICE_PRESETS.map(v => (
                    <button key={v} type="button" onClick={() => set('price', v)} aria-pressed={draft.price === v}
                      className={cn('h-7 px-2.5 rounded-md border text-xs font-medium', draft.price === v ? 'border-primary bg-primary/10 text-primary' : 'border-zinc-200 dark:border-white/10 text-zinc-500 hover:border-primary/40')}>{short(v)}</button>
                  ))}
                </div>
                {draft.price > 0 && <p className="mt-1.5 text-[11px] text-zinc-500">{feePercent > 0 ? `Phí nền tảng ${feePercent}% (${formatVnd(fee)}) · bạn nhận` : 'Bạn nhận'} <strong className="text-zinc-700 dark:text-slate-200">{formatVnd(draft.price - fee)}</strong> mỗi lượt bán.</p>}

                <label className="mt-3 flex items-start gap-2 text-xs text-zinc-600 dark:text-slate-300 cursor-pointer">
                  <input type="checkbox" checked={draft.fullPrice !== null} onChange={e => set('fullPrice', e.target.checked ? Math.max(draft.price * 2, 99_000) : null)} className="mt-0.5 accent-[var(--color-brand)]" />
                  <span><strong className="font-semibold">Thêm gói Full</strong> — giá trên là gói Thường (chỉ các file có lúc mua); gói Full được thêm mọi bản cập nhật về sau{draft.privateLink ? ' và link riêng' : ''}.</span>
                </label>
                {draft.fullPrice !== null && (
                  <div className="mt-2">
                    <FieldLabel htmlFor="p-full">Giá gói Full</FieldLabel>
                    <div className="relative">
                      <input id="p-full" inputMode="numeric" value={draft.fullPrice ? draft.fullPrice.toLocaleString('vi-VN') : ''}
                        onChange={e => set('fullPrice', Math.min(50_000_000, Number(e.target.value.replace(/\D/g, '')) || 0))}
                        className={cn(fieldClass, 'pr-10 tabular-nums font-semibold')} />
                      <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-zinc-400">đ</span>
                    </div>
                    <p className="mt-1.5 text-[11px] text-zinc-500">
                      {draft.fullPrice <= draft.price ? 'Giá Full phải cao hơn giá Thường.' : <>Người mua gói Thường nâng lên Full với giá {formatVnd(draft.fullPrice - draft.price)} (phần chênh lệch).</>}
                    </p>
                  </div>
                )}

                {(draft.price > 0 || draft.fullPrice !== null) && (
                  <>
                    <label className="mt-3 flex items-start gap-2 text-xs text-zinc-600 dark:text-slate-300 cursor-pointer">
                      <input type="checkbox" checked={draft.trialDays !== null} onChange={e => set('trialDays', e.target.checked ? 7 : null)} className="mt-0.5 accent-[var(--color-brand)]" />
                      <span><strong className="font-semibold">Cho dùng thử</strong> — với plugin/MCP có kiểm tra bản quyền qua Lenote (<a href="/docs/product-license.md" target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">hướng dẫn</a>). Mỗi tài khoản (và mỗi máy) chỉ được thử một lần.</span>
                    </label>
                    {draft.trialDays !== null && (
                      <div className="mt-2 flex items-center gap-2">
                        <input id="p-trial" aria-label="Số ngày dùng thử" inputMode="numeric" value={draft.trialDays || ''}
                          onChange={e => set('trialDays', Math.min(TRIAL_DAYS_MAX, Number(e.target.value.replace(/\D/g, '')) || 0))}
                          className={cn(fieldClass, 'w-20 tabular-nums font-semibold')} />
                        <span className="text-xs text-zinc-500">ngày (tối đa {TRIAL_DAYS_MAX})</span>
                      </div>
                    )}
                  </>
                )}
              </>
            ) : <p className="text-[11px] rounded-lg px-3 py-2 bg-zinc-50 text-zinc-600 dark:bg-white/5 dark:text-slate-400">Hệ thống chưa có tài khoản nhận tiền, nên hiện chỉ bán được sản phẩm miễn phí.</p>}
          </div>

          <div>
            <FieldLabel>Ảnh bìa</FieldLabel>
            <div className="relative aspect-[16/9] overflow-hidden rounded-lg border border-card-line">
              <ProductCover src={draft.coverImage} label={categoryLabel} />
              {coverBusy && <div className="absolute inset-0 flex items-center justify-center bg-white/60 dark:bg-black/40"><Loader2 className="w-5 h-5 animate-spin" /></div>}
            </div>
            <div className="mt-2 flex gap-2">
              <button type="button" onClick={() => coverInput.current?.click()} disabled={coverBusy} className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg border border-zinc-300 dark:border-white/10 text-xs font-semibold text-zinc-700 dark:text-slate-200 hover:border-primary/50"><ImagePlus className="w-3.5 h-3.5" /> {draft.coverImage ? 'Đổi ảnh' : 'Tải ảnh'}</button>
              {draft.coverImage && <button type="button" onClick={() => set('coverImage', null)} className="h-8 px-2.5 rounded-lg text-xs text-zinc-500 hover:bg-zinc-100 dark:hover:bg-white/5">Bỏ ảnh</button>}
            </div>
            <input ref={coverInput} type="file" accept="image/*" className="hidden" onChange={e => { void onCover(e.target.files?.[0]); e.target.value = ''; }} />
          </div>

          <div className="grid gap-2 border-t border-zinc-100 dark:border-white/5 pt-4">
            <button type="button" onClick={save} disabled={isPending || coverBusy || !!upload} className="ui-button ui-button-secondary w-full justify-center disabled:opacity-50">
              {isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} {id ? 'Lưu thay đổi' : 'Tạo sản phẩm'}
            </button>
            {id && status === 'DRAFT' && (
              <>
                <button type="button" onClick={() => publish(true)} disabled={isPending || !!blocker || !!upload} className="ui-button w-full justify-center disabled:opacity-50">
                  <Rocket className="w-4 h-4" /> Đăng bán
                </button>
                {blocker && <p className="text-[11px] text-zinc-500">{blocker}</p>}
              </>
            )}
            {id && status === 'PUBLISHED' && (
              <button type="button" onClick={() => publish(false)} disabled={isPending} className="h-9 rounded-lg text-sm font-medium text-zinc-600 dark:text-slate-300 hover:bg-zinc-100 dark:hover:bg-white/5">Ngừng bán (về bản nháp)</button>
            )}
            {id && status !== 'HIDDEN' && (
              <div className="border-t border-zinc-100 dark:border-white/5 pt-3 mt-1">
                <button type="button" onClick={() => setReleasing(true)} disabled={isPending || !!upload} className="ui-button ui-button-secondary w-full justify-center disabled:opacity-50">
                  <PackagePlus className="w-4 h-4" /> Phát hành bản mới
                </button>
                <p className="mt-1.5 text-[11px] text-zinc-500">{releases.length > 0 ? `Bản mới nhất ${releases[0].version} · ${releases.length} bản đã phát hành.` : 'Ghi lại phiên bản kèm ghi chú thay đổi và báo cho người đã mua.'}</p>
              </div>
            )}
            {id && (
              <button type="button" onClick={remove} disabled={isPending} className="inline-flex items-center justify-center gap-1 h-8 rounded-lg text-xs text-zinc-400 hover:text-rose-600"><Trash2 className="w-3.5 h-3.5" /> Xóa sản phẩm</button>
            )}
          </div>
        </section>
      </aside>
      {releasing && <ReleaseDialog current={draft.version} files={files} buyers={initial?.buyers ?? 0} tiered={draft.fullPrice !== null} onClose={() => setReleasing(false)} onRelease={release} />}
    </div>
  );
}
