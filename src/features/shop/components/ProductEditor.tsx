'use client';

import { useCallback, useEffect, useRef, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, ArrowRight, Check, CheckCircle2, Circle, Eye, FileArchive, ImagePlus, Loader2, PackagePlus, Pencil, Rocket, Save, Trash2, Upload, X } from 'lucide-react';
import { toast } from 'sonner';
import MarkdownViewer from '@/components/shared/MarkdownViewer';
import { uploadImage } from '@/lib/compress-image';
import { Dialog, FieldLabel, Select, fieldClass } from '@/features/consultations/components/dialog-ui';
import { formatVnd } from '@/features/consultations/lib/payment';
import { platformFee } from '@/features/consultations/lib/packages';
import { deleteProductAction, deleteProductFileAction, publishReleaseAction, saveProductAction, setProductPublishedAction, type EditableProduct } from '../actions/products';
import { FILE_MAX_BYTES, MAX_FILES, RELEASE_NOTES_MAX, SUMMARY_MAX, TITLE_MAX, TRIAL_DAYS_MAX, formatBytes, publishBlocker, suggestNextVersion, type CategoryOption, type ProductInput } from '../lib/product';
import { ProductCover } from './ProductCard';
import PreviewDrawer from './PreviewDrawer';
import ProductPreview from './ProductPreview';
import { cn } from '@/lib/utils';

const PRICE_PRESETS = [0, 99_000, 199_000, 499_000, 999_000];
const short = (v: number) => (v === 0 ? 'Miễn phí' : v >= 1_000_000 ? `${v / 1_000_000}tr` : `${v / 1000}k`);
const EMPTY: ProductInput = { title: '', summary: '', description: '', category: '', price: 0, fullPrice: null, trialDays: null, coverImage: null, version: '', installGuide: '', privateLink: '' };

/** Markdown textarea, with a preview toggle unless the page beside the form already shows the text. */
function MarkdownField({ id, label, hint, value, onChange, rows, placeholder, canPreview = true }: { id: string; label: string; hint?: string; canPreview?: boolean; value: string; onChange: (v: string) => void; rows: number; placeholder: string }) {
  const [preview, setPreview] = useState(false);
  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <FieldLabel htmlFor={id} hint={hint}>{label}</FieldLabel>
        {canPreview && <button type="button" onClick={() => setPreview(v => !v)} className="mb-1.5 inline-flex items-center gap-1 text-[11px] font-semibold text-primary hover:underline">
          {preview ? <><Pencil className="w-3 h-3" /> Soạn</> : <><Eye className="w-3 h-3" /> Xem trước</>}
        </button>}
      </div>
      {preview ? (
        <div className="min-h-24 rounded-lg border border-zinc-200 dark:border-white/10 px-4 py-3">
          {value.trim() ? <MarkdownViewer content={value} compact leftAlign variant="note" className="article-flow flow-small" /> : <p className="text-sm text-zinc-400">Chưa có nội dung.</p>}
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

const STEPS = ['Cài đặt', 'Mô tả & hướng dẫn', 'Đăng bán'] as const;
/** Seven to three: a main card, and a smaller one beside it. */
const SPLIT = 'lg:grid-cols-[minmax(0,7fr)_minmax(0,3fr)]';

/** Create or edit a product in three steps; the product page as it will look slides in beside them when asked for. */
export default function ProductEditor({ initial, initialStep = 1, paymentReady, feePercent, categories }: { initial: EditableProduct | null; initialStep?: number; paymentReady: boolean; feePercent: number; categories: CategoryOption[] }) {
  const router = useRouter();
  const [draft, setDraft] = useState<ProductInput>(initial ?? { ...EMPTY, category: categories[0]?.slug ?? '' });
  const category = categories.find(c => c.slug === draft.category);
  const [files, setFiles] = useState(initial?.files ?? []);
  const [status, setStatus] = useState(initial?.status ?? 'DRAFT');
  const [upload, setUpload] = useState<{ name: string; progress: number } | null>(null);
  const [coverBusy, setCoverBusy] = useState(false);
  // A new product has only its first step until it is saved.
  const [step, setStep] = useState(initial ? Math.min(Math.max(initialStep, 1), STEPS.length) : 1);
  const form = useRef<HTMLDivElement>(null);
  const [preview, setPreview] = useState<'closed' | 'open' | 'closing'>('closed');
  const previewButton = useRef<HTMLButtonElement>(null);
  const closePreview = useCallback(() => {
    setPreview(p => (p === 'open' ? 'closing' : p));
    // Focus goes back to the button only if it was in the drawer, not out of a field being typed in.
    if (document.activeElement?.closest('#preview-drawer')) previewButton.current?.focus({ preventScroll: true });
  }, []);
  const [releasing, setReleasing] = useState(false);
  const releases = initial?.releases ?? [];
  const [isPending, startTransition] = useTransition();
  const [dragging, setDragging] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const coverInput = useRef<HTMLInputElement>(null);
  // What the server has. Leaving the page with anything newer asks first, as there is no separate save button.
  const [saved, setSaved] = useState(() => JSON.stringify(draft));
  const dirty = JSON.stringify(draft) !== saved;
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  const persist = async () => {
    const res = await saveProductAction(id, draft);
    if (res.success) setSaved(JSON.stringify(draft));
    return res;
  };
  const set = <K extends keyof ProductInput>(k: K, v: ProductInput[K]) => setDraft(d => ({ ...d, [k]: v }));
  const id = initial?.id ?? null;
  const fee = platformFee(draft.price, feePercent);
  const canPrice = paymentReady || draft.price > 0;
  const blocker = publishBlocker({ ...draft, files: files.length, installGuide: draft.installGuide || null, privateLink: draft.privateLink || null }, paymentReady);

  const delivers = files.length > 0 || !!draft.installGuide.trim() || !!draft.privateLink.trim();
  const described = draft.description.trim().length >= 30;
  const paid = draft.price > 0 || !!draft.fullPrice;
  const checks: { label: string; hint: string; ok: boolean; step?: number }[] = [
    { label: 'Tên và mô tả ngắn', hint: 'Tên từ 3 ký tự, mô tả từ 10 ký tự.', ok: draft.title.trim().length >= 3 && draft.summary.trim().length >= 10, step: 1 },
    { label: 'Mô tả chi tiết', hint: 'Ít nhất 30 ký tự.', ok: described, step: 2 },
    { label: 'Thứ người mua nhận được', hint: 'Thêm file, hướng dẫn hoặc link riêng.', ok: delivers, step: 1 },
    { label: 'Ảnh bìa (nên có)', hint: 'Dễ được chú ý hơn.', ok: !!draft.coverImage, step: 1 },
    ...(paid && !paymentReady ? [{ label: 'Tài khoản nhận tiền', hint: 'Hiện chỉ đăng được sản phẩm miễn phí.', ok: false }] : []),
  ];
  const done = [checks[0].ok, described && delivers, status === 'PUBLISHED'];

  const goTo = (n: number) => {
    setStep(n);
    // Steps differ in height: start each one from its top.
    if (form.current && form.current.getBoundingClientRect().top < 0) form.current.scrollIntoView({ block: 'start' });
  };

  /** Any step, from the step bar or "Quay lại". A draft is saved on the way; an unfinished one still lets you move. */
  const jump = (n: number) => {
    goTo(n);
    if (!id || status !== 'DRAFT' || !dirty) return;
    startTransition(async () => {
      const res = await persist();
      if (!res.success) toast.error(`Chưa lưu: ${res.error}`);
    });
  };

  /** "Tiếp tục": saves a draft and stays put if something is wrong. A product on sale only changes with "Cập nhật sản phẩm". */
  const next = () => {
    if (id && (status !== 'DRAFT' || !dirty)) { goTo(step + 1); return; }
    startTransition(async () => {
      const res = await persist();
      if (!res.success) { toast.error(res.error); return; }
      if (id) goTo(step + 1);
      else router.replace(`/shop/manage/${res.id}?step=2`);
    });
  };

  const update = () => startTransition(async () => {
    const res = await persist();
    if (!res.success) { toast.error(res.error); return; }
    toast.success('Đã cập nhật sản phẩm');
    router.refresh();
  });

  const publish = (published: boolean) => startTransition(async () => {
    // Save pending edits first so what's published is what's on screen.
    const stored = await persist();
    if (!stored.success) { toast.error(stored.error); return; }
    const res = await setProductPublishedAction(id!, published);
    if (!res.success) { toast.error(res.error); return; }
    setStatus(published ? 'PUBLISHED' : 'DRAFT');
    toast.success(published ? 'Sản phẩm đã lên cửa hàng' : 'Đã chuyển về bản nháp');
    router.refresh();
  });

  const release = async (version: string, notes: string) => {
    // Unsaved edits to the guide or link would otherwise be left out of the release.
    const stored = await persist();
    if (!stored.success) { toast.error(stored.error); return false; }
    const res = await publishReleaseAction(id!, { version, notes });
    if (!res.success) { toast.error(res.error); return false; }
    const released = { ...draft, version: res.version };
    setDraft(released);
    setSaved(JSON.stringify(released));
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
  const onFile = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > FILE_MAX_BYTES) { toast.error(`File quá lớn (tối đa ${formatBytes(FILE_MAX_BYTES)})`); return; }
    // Files belong to a product: a new one is saved as a draft first, and its own page opens once the file is up.
    let productId = id;
    if (!productId) {
      setUpload({ name: file.name, progress: 0 });
      const res = await persist().catch(() => ({ success: false as const, error: 'Không lưu được bản nháp' }));
      if (!res.success) { setUpload(null); toast.error(`Chưa thêm được file: ${res.error}`); return; }
      productId = res.id;
    }
    const openDraft = () => { if (!id) router.replace(`/shop/manage/${productId}`); };
    const form = new FormData();
    form.append('productId', productId);
    form.append('file', file);
    const xhr = new XMLHttpRequest();
    setUpload({ name: file.name, progress: 0 });
    xhr.upload.onprogress = e => e.lengthComputable && setUpload({ name: file.name, progress: Math.round((e.loaded / e.total) * 100) });
    xhr.onload = () => {
      if (id) setUpload(null);
      openDraft();
      let body: { id?: string; name?: string; size?: number; error?: string } = {};
      try { body = JSON.parse(xhr.responseText); } catch { /* not JSON */ }
      if (xhr.status !== 200 || !body.id) { toast.error(body.error ?? 'Tải file thất bại'); return; }
      setFiles(fs => [...fs, { id: body.id!, name: body.name!, size: body.size! }]);
      toast.success(`Đã thêm ${body.name}`);
    };
    xhr.onerror = () => { if (id) setUpload(null); openDraft(); toast.error('Mất kết nối khi tải file'); };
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

  const facts: [string, string, string?][] = [
    ['Giá', draft.price > 0 ? formatVnd(draft.price) : 'Miễn phí', draft.price > 0 ? `Bạn nhận ${formatVnd(draft.price - fee)}` : undefined],
    ['Gói Full', draft.fullPrice !== null ? formatVnd(draft.fullPrice) : 'Không có', draft.trialDays ? `Dùng thử ${draft.trialDays} ngày` : undefined],
    ['File tải về', files.length > 0 ? `${files.length} file` : 'Chưa có', files.length > 0 ? formatBytes(files.reduce((n, f) => n + f.size, 0)) : undefined],
    ['Kèm theo', [draft.installGuide.trim() && 'Hướng dẫn', draft.privateLink.trim() && 'Link riêng'].filter(Boolean).join(', ') || 'Không có'],
  ];

  return (
    <div>
      <header className="@container mb-5">
        <div className="space-y-5">
          {/* The way back, then the product's name and status right after it; a long name takes its own line. */}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <Link href="/shop/manage" className="inline-flex shrink-0 items-center gap-1.5 text-sm font-medium text-zinc-500 hover:text-zinc-800 dark:hover:text-white"><ArrowLeft className="h-4 w-4" /> Cửa hàng của tôi</Link>
            <span aria-hidden className="text-zinc-300 max-sm:hidden dark:text-zinc-600">/</span>
            <div className="flex max-w-full min-w-0 items-center gap-3">
              <h1 className="truncate font-display text-xl font-semibold text-zinc-800 dark:text-white">{draft.title.trim() || (id ? 'Sửa sản phẩm' : 'Thêm sản phẩm')}</h1>
              <span className={cn('shrink-0 text-[10px] font-bold uppercase tracking-wider px-2 py-1 rounded-md',
                status === 'PUBLISHED' ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400' : status === 'HIDDEN' ? 'bg-rose-50 text-rose-700' : 'bg-zinc-100 text-zinc-600 dark:bg-white/5')}>
                {status === 'PUBLISHED' ? 'Đang bán' : status === 'HIDDEN' ? 'Bị ẩn bởi quản trị viên' : 'Bản nháp'}
              </span>
            </div>
          </div>
          {/* From the form's left edge: the steps, then the preview button (its icon alone where the row is tight). */}
          <div className="flex flex-wrap items-center gap-3">
            <nav aria-label="Các bước" className={cn('flex max-w-full gap-1 overflow-x-auto rounded-full bg-zinc-100 p-1 dark:bg-white/5 sm:w-fit')}>
        {STEPS.map((label, i) => {
          const n = i + 1;
          const locked = !id && n > 1;
          return (
            <button key={label} type="button" onClick={() => jump(n)} disabled={locked || isPending} aria-current={step === n ? 'step' : undefined}
              title={locked ? 'Điền thông tin rồi bấm Tiếp tục trước' : undefined}
              className={cn('flex shrink-0 items-center gap-2 rounded-full px-3.5 py-1.5 text-[13px] font-medium transition-colors disabled:cursor-not-allowed',
                step === n ? 'bg-white text-zinc-900 shadow-sm dark:bg-slate-700 dark:text-white' : 'text-zinc-500 enabled:hover:text-zinc-900 disabled:opacity-60 dark:enabled:hover:text-white')}>
              <span className={cn('grid h-5 w-5 place-items-center rounded-full text-[11px] font-semibold',
                done[i] && step !== n ? 'bg-emerald-600 text-white' : step === n ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-900' : 'bg-zinc-200 text-zinc-600 dark:bg-white/10 dark:text-slate-300')}>
                {done[i] && step !== n ? <Check className="h-3 w-3" /> : n}
              </span>
              {label}
            </button>
          );
        })}
      </nav>
            <button ref={previewButton} type="button" onClick={() => (preview === 'open' ? closePreview() : setPreview('open'))} aria-expanded={preview === 'open'}
              className="shrink-0 ui-button ui-button-secondary !h-9 !min-h-0 !px-4 !text-[13px]">
              <Eye className="h-4 w-4" /> Xem trước
            </button>
              {id && status !== 'DRAFT' && dirty && step !== STEPS.length && (
              <button type="button" onClick={() => goTo(STEPS.length)} className="text-xs font-semibold text-amber-700 hover:underline dark:text-amber-300">Có thay đổi chưa cập nhật</button>
            )}
          </div>
        </div>
      </header>

        {/* While a new product's first file goes up, its form waits: the page it opens next has what was saved. */}
        <div ref={form} inert={!id && !!upload} className="min-w-0 scroll-mt-28 space-y-6">
          {step === 1 && (
            <div className={cn('grid gap-6', SPLIT)}>
        <section className="ui-panel flex flex-col gap-6 p-6">
          <h2 className="text-sm font-semibold text-zinc-800 dark:text-white">Cài đặt sản phẩm</h2>
          <div>
            <FieldLabel htmlFor="p-title">Tên sản phẩm</FieldLabel>
            <input id="p-title" value={draft.title} maxLength={TITLE_MAX} onChange={e => set('title', e.target.value)} placeholder="Ví dụ: Revit MCP Server" className={fieldClass} />
          </div>
          <div>
            <FieldLabel htmlFor="p-summary" hint={`${draft.summary.length}/${SUMMARY_MAX}`}>Mô tả ngắn</FieldLabel>
            {/* Room to read it whole; still one paragraph, as the cards show it. */}
            <textarea id="p-summary" rows={3} value={draft.summary} maxLength={SUMMARY_MAX} onChange={e => set('summary', e.target.value.replace(/\s*\n\s*/g, ' '))} placeholder="Một, hai câu nói sản phẩm giúp được gì" className={cn(fieldClass, 'block h-auto resize-none py-2.5 leading-relaxed')} />
          </div>
          <div className="grid gap-6 sm:grid-cols-2">
            <div>
              <FieldLabel htmlFor="p-category">Danh mục</FieldLabel>
              <Select id="p-category" value={draft.category} onChange={e => set('category', e.target.value)}>
                {categories.map(c => <option key={c.slug} value={c.slug}>{c.label}</option>)}
              </Select>
            </div>
            <div>
              <FieldLabel htmlFor="p-version" hint={releases.length > 0 ? '(đổi khi phát hành)' : '(không bắt buộc)'}>Phiên bản</FieldLabel>
              <input id="p-version" value={draft.version} maxLength={20} onChange={e => set('version', e.target.value)} placeholder="1.0.0" readOnly={releases.length > 0}
                className={cn(fieldClass, releases.length > 0 && 'bg-zinc-50 text-zinc-500 dark:bg-white/5')} />
            </div>
          </div>

          <div className="flex flex-1 flex-col">
            <FieldLabel hint={id && (initial?.buyers ?? 0) > 0 ? '(đổi file xong, nhớ phát hành bản mới)' : undefined}>File tải về</FieldLabel>
            {draft.fullPrice !== null && <p className="mb-2 text-[11px] text-zinc-500">File thêm sau này chỉ gói Full tải được.</p>}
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
                  <button type="button" onClick={() => fileInput.current?.click()}
                    onDragOver={e => { e.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)}
                    onDrop={e => { e.preventDefault(); setDragging(false); void onFile(e.dataTransfer.files[0]); }}
                    className={cn('flex min-h-24 w-full flex-1 flex-col items-center justify-center gap-1 rounded-lg border border-dashed px-3 py-4 text-primary lg:max-h-56', dragging ? 'border-primary bg-primary/10' : 'border-primary/40 bg-primary/[0.03] hover:bg-primary/[0.06]')}>
                    <Upload className="mb-0.5 h-5 w-5" />
                    <span className="text-[13px] font-semibold">Chọn file hoặc kéo thả vào đây</span>
                    <span className="text-xs text-zinc-500">.zip, .pdf, .md, .dll… tối đa {formatBytes(FILE_MAX_BYTES)}</span>
                  </button>
                )}
                <input ref={fileInput} type="file" className="hidden" onChange={e => { void onFile(e.target.files?.[0]); e.target.value = ''; }} />
          </div>
        </section>

        <section className="ui-panel p-6 space-y-6">
          <h2 className="text-sm font-semibold text-zinc-800 dark:text-white">Giá và ảnh bìa</h2>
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
                <div className="mt-2 flex gap-1">
                  {PRICE_PRESETS.map(v => (
                    <button key={v} type="button" onClick={() => set('price', v)} aria-pressed={draft.price === v}
                      className={cn('h-7 flex-auto whitespace-nowrap rounded-md border px-1 text-[11px] font-medium', draft.price === v ? 'border-primary bg-primary/10 text-primary' : 'border-zinc-200 dark:border-white/10 text-zinc-500 hover:border-primary/40')}>{short(v)}</button>
                  ))}
                </div>
                {draft.price > 0 && <p className="mt-2 text-xs text-zinc-500">Bạn nhận <strong className="text-zinc-700 dark:text-slate-200">{formatVnd(draft.price - fee)}</strong>{feePercent > 0 && ` (phí ${feePercent}%)`}</p>}

                <label className="mt-5 flex items-start gap-2.5 text-[13px] text-zinc-600 dark:text-slate-300 cursor-pointer">
                  <input type="checkbox" checked={draft.fullPrice !== null} onChange={e => set('fullPrice', e.target.checked ? Math.max(draft.price * 2, 99_000) : null)} className="mt-0.5 accent-[var(--color-brand)]" />
                  <span><strong className="font-semibold">Thêm gói Full</strong><span className="block text-zinc-500">Có mọi bản cập nhật{draft.privateLink ? ' và link riêng' : ' về sau'}</span></span>
                </label>
                {draft.fullPrice !== null && (
                  <div className="mt-4">
                    <FieldLabel htmlFor="p-full">Giá gói Full</FieldLabel>
                    <div className="relative">
                      <input id="p-full" inputMode="numeric" value={draft.fullPrice ? draft.fullPrice.toLocaleString('vi-VN') : ''}
                        onChange={e => set('fullPrice', Math.min(50_000_000, Number(e.target.value.replace(/\D/g, '')) || 0))}
                        className={cn(fieldClass, 'pr-10 tabular-nums font-semibold')} />
                      <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-zinc-400">đ</span>
                    </div>
                    <p className="mt-2 text-xs text-zinc-500">
                      {draft.fullPrice <= draft.price ? 'Giá Full phải cao hơn giá Thường.' : <>Nâng từ gói Thường: {formatVnd(draft.fullPrice - draft.price)}</>}
                    </p>
                  </div>
                )}

                {(draft.price > 0 || draft.fullPrice !== null) && (
                  <>
                    <label className="mt-5 flex items-start gap-2.5 text-[13px] text-zinc-600 dark:text-slate-300 cursor-pointer">
                      <input type="checkbox" checked={draft.trialDays !== null} onChange={e => set('trialDays', e.target.checked ? 7 : null)} className="mt-0.5 accent-[var(--color-brand)]" />
                      <span><strong className="font-semibold">Cho dùng thử</strong><span className="block text-zinc-500">Cần kiểm tra bản quyền qua Lenote (<a href="/docs/product-license.md" target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">hướng dẫn</a>). Ai đăng nhập cũng tải được file và xem hướng dẫn cài trước khi mua, nên sản phẩm phải tự khóa khi hết hạn.</span></span>
                    </label>
                    {draft.trialDays !== null && (
                      <div className="mt-3 flex items-center gap-2">
                        <input id="p-trial" aria-label="Số ngày dùng thử" inputMode="numeric" value={draft.trialDays || ''}
                          onChange={e => set('trialDays', Math.min(TRIAL_DAYS_MAX, Number(e.target.value.replace(/\D/g, '')) || 0))}
                          className={cn(fieldClass, 'w-20 tabular-nums font-semibold')} />
                        <span className="text-xs text-zinc-500">ngày (tối đa {TRIAL_DAYS_MAX})</span>
                      </div>
                    )}
                  </>
                )}
              </>
            ) : <p className="text-[11px] rounded-lg px-3 py-2 bg-zinc-50 text-zinc-600 dark:bg-white/5 dark:text-slate-400">Hiện chỉ đăng được sản phẩm miễn phí.</p>}
          </div>

          <div>
            <FieldLabel>Ảnh bìa</FieldLabel>
            <button type="button" onClick={() => coverInput.current?.click()} disabled={coverBusy} aria-label={draft.coverImage ? 'Đổi ảnh bìa' : 'Thêm ảnh bìa'}
              className={cn('relative block aspect-[16/9] w-full overflow-hidden rounded-lg border', draft.coverImage ? 'border-card-line' : 'border-dashed border-primary/40 bg-primary/[0.03] hover:bg-primary/[0.06]')}>
              {draft.coverImage ? <ProductCover src={draft.coverImage} label="" /> : (
                <span className="flex h-full flex-col items-center justify-center gap-1 text-primary">
                  <ImagePlus className="mb-0.5 h-5 w-5" /> <span className="text-[13px] font-semibold">Thêm ảnh bìa</span> <span className="text-xs text-zinc-500">Ảnh ngang 16:9</span>
                </span>
              )}
              {coverBusy && <span className="absolute inset-0 flex items-center justify-center bg-white/60 dark:bg-black/40"><Loader2 className="w-5 h-5 animate-spin" /></span>}
            </button>
            {draft.coverImage && (
              <div className="mt-2 flex gap-2">
                <button type="button" onClick={() => coverInput.current?.click()} disabled={coverBusy} className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg border border-zinc-300 dark:border-white/10 text-xs font-semibold text-zinc-700 dark:text-slate-200 hover:border-primary/50"><ImagePlus className="w-3.5 h-3.5" /> Đổi ảnh</button>
                <button type="button" onClick={() => set('coverImage', null)} className="h-8 px-2.5 rounded-lg text-xs text-zinc-500 hover:bg-zinc-100 dark:hover:bg-white/5">Bỏ ảnh</button>
              </div>
            )}
            <input ref={coverInput} type="file" accept="image/*" className="hidden" onChange={e => { void onCover(e.target.files?.[0]); e.target.value = ''; }} />
          </div>
        </section>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-6">
        <section className="ui-panel p-6">
          <MarkdownField id="p-desc" canPreview={false} label="Mô tả chi tiết" hint="(markdown)" rows={24} value={draft.description} onChange={v => set('description', v)}
            placeholder={'## Tính năng\n- Kết nối Claude với Revit\n- …\n\n## Yêu cầu\n- Revit 2024+'} />
        </section>

        <section className="ui-panel space-y-6 p-6">
          <div>
            <h2 className="text-sm font-semibold text-zinc-800 dark:text-white">Người mua nhận được</h2>
            <p className="text-xs text-zinc-500 mt-0.5">Chỉ người đã mua mới thấy.</p>
          </div>

          <MarkdownField id="p-guide" label="Hướng dẫn cài đặt" hint="(markdown)" rows={8} value={draft.installGuide} onChange={v => set('installGuide', v)}
            placeholder={'1. Giải nén file\n2. Thêm vào cấu hình Claude:\n```json\n{ "mcpServers": { … } }\n```'} />

          <div>
            <FieldLabel htmlFor="p-link" hint={draft.fullPrice !== null ? '(chỉ gói Full thấy)' : '(không bắt buộc)'}>Link riêng</FieldLabel>
            <input id="p-link" type="url" value={draft.privateLink} onChange={e => set('privateLink', e.target.value)} placeholder="https://github.com/…" className={fieldClass} />
          </div>
        </section>
            </div>
          )}

          {step === 3 && (
            <div className={cn('grid items-start gap-6', SPLIT)}>
              <div className="min-w-0 space-y-6">
              {/* A last look at what is about to be sold, each part a click from where it is edited. */}
              <section className="ui-panel p-6">
                <div className="flex items-center justify-between gap-3">
                  <h2 className="text-sm font-semibold text-zinc-800 dark:text-white">Tóm tắt sản phẩm</h2>
                  <button type="button" onClick={() => jump(1)} className="text-xs font-semibold text-primary hover:underline">Sửa</button>
                </div>
                <div className="mt-4 flex flex-col gap-5 sm:flex-row">
                  <div className="aspect-[16/9] w-full shrink-0 self-start overflow-hidden rounded-xl border border-card-line bg-primary/[0.03] sm:w-60">
                    <ProductCover src={draft.coverImage} label="Chưa có ảnh bìa" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs text-zinc-500">{category?.label}{draft.version.trim() && ` · v${draft.version.trim().replace(/^v/i, '')}`}</p>
                    <p className="mt-1 break-words text-lg font-semibold leading-snug text-zinc-800 dark:text-white">{draft.title.trim() || 'Chưa có tên'}</p>
                    <p className="mt-1 break-words text-sm leading-relaxed text-zinc-600 dark:text-slate-300">{draft.summary.trim() || 'Chưa có mô tả ngắn.'}</p>
                  </div>
                </div>
                <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-4 border-t border-zinc-100 pt-4 dark:border-white/5 sm:grid-cols-4">
                  {facts.map(([label, value, note]) => (
                    <div key={label} className="min-w-0">
                      <dt className="text-xs text-zinc-500">{label}</dt>
                      <dd className="mt-0.5 text-sm font-semibold text-zinc-800 dark:text-white">{value}{note && <span className="block text-xs font-normal text-zinc-500">{note}</span>}</dd>
                    </div>
                  ))}
                </dl>
              </section>

              <section className="ui-panel p-6">
                <h2 className="text-sm font-semibold text-zinc-800 dark:text-white">{status === 'PUBLISHED' ? 'Sản phẩm đang bán' : 'Kiểm tra trước khi đăng'}</h2>
                <ul className="mt-3 divide-y divide-zinc-100 dark:divide-white/5">
                  {checks.map(c => (
                    <li key={c.label} className="flex items-center gap-2.5 py-3.5 text-sm">
                      {c.ok ? <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" /> : <Circle className="h-4 w-4 shrink-0 text-zinc-300 dark:text-zinc-600" />}
                      <span className="min-w-0 flex-1 text-zinc-700 dark:text-slate-200">{c.label}{!c.ok && <span className="block text-xs text-zinc-500">{c.hint}</span>}</span>
                      {!c.ok && c.step && <button type="button" onClick={() => jump(c.step!)} className="shrink-0 text-xs font-semibold text-primary hover:underline">Bổ sung</button>}
                    </li>
                  ))}
                </ul>
                {status !== 'DRAFT' && (
                  <button type="button" onClick={update} disabled={isPending || !dirty || !!upload || coverBusy} className="ui-button mt-4 flex! w-full justify-center sm:ml-auto sm:w-fit sm:min-w-52 disabled:opacity-50">
                    {isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} {dirty ? 'Cập nhật sản phẩm' : 'Không có thay đổi'}
                  </button>
                )}
                {status === 'DRAFT' && (
                  <button type="button" onClick={() => publish(true)} disabled={isPending || !!blocker || !!upload || coverBusy} className="ui-button mt-4 flex! w-full justify-center sm:ml-auto sm:w-fit sm:min-w-52 disabled:opacity-50">
                    {isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Rocket className="w-4 h-4" />} Đăng bán
                  </button>
                )}
              </section>
              </div>

        {id && (
          <section className="ui-panel grid gap-3 p-6">
            <h2 className="mb-1 text-sm font-semibold text-zinc-800 dark:text-white">Quản lý sản phẩm</h2>
            {id && status === 'PUBLISHED' && (
              <button type="button" onClick={() => publish(false)} disabled={isPending} className="h-9 rounded-lg text-sm font-medium text-zinc-600 dark:text-slate-300 hover:bg-zinc-100 dark:hover:bg-white/5">Ngừng bán (về bản nháp)</button>
            )}
            {id && status !== 'HIDDEN' && (
              <div className="border-t border-zinc-100 dark:border-white/5 pt-3 mt-1">
                <button type="button" onClick={() => setReleasing(true)} disabled={isPending || !!upload} className="ui-button ui-button-secondary w-full justify-center disabled:opacity-50">
                  <PackagePlus className="w-4 h-4" /> Phát hành bản mới
                </button>
                <p className="mt-2 text-xs text-zinc-500">{releases.length > 0 ? `Mới nhất: ${releases[0].version} · ${releases.length} bản` : 'Báo cho người đã mua.'}</p>
              </div>
            )}
            {id && (
              <button type="button" onClick={remove} disabled={isPending} className="inline-flex items-center justify-center gap-1 h-8 rounded-lg text-xs text-zinc-400 hover:text-rose-600"><Trash2 className="w-3.5 h-3.5" /> Xóa sản phẩm</button>
            )}
          </section>
        )}
            </div>
          )}

          <div className="flex items-center justify-between gap-3">
            {step > 1 ? <button type="button" onClick={() => jump(step - 1)} disabled={isPending} className="ui-button ui-button-secondary !h-10 !min-h-0 !px-5 !text-sm disabled:opacity-50"><ArrowLeft className="h-4 w-4" /> Quay lại</button> : <span />}
            {step < STEPS.length && (
              <button type="button" onClick={next} disabled={isPending || coverBusy || !!upload} className="ui-button !h-10 !min-h-0 !px-5 !text-sm disabled:opacity-50">
                {isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null} {id ? 'Tiếp tục' : 'Lưu nháp và tiếp tục'} <ArrowRight className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>

      {preview !== 'closed' && (
        <PreviewDrawer title="Xem trước" closing={preview === 'closing'} onClose={closePreview} onClosed={() => setPreview('closed')}>
          <ProductPreview draft={draft} category={category} files={files} slug={initial?.slug ?? ''} />
        </PreviewDrawer>
      )}
      {releasing && <ReleaseDialog current={draft.version} files={files} buyers={initial?.buyers ?? 0} tiered={draft.fullPrice !== null} onClose={() => setReleasing(false)} onRelease={release} />}
    </div>
  );
}
