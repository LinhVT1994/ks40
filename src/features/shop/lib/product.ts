/**
 * Shop products: categories, input validation and order rules. Pure functions — safe on server and client.
 */
import { PRICE_MAX, formatVnd } from '@/features/consultations/lib/payment';
import { PRICE_MIN } from '@/features/consultations/lib/packages';

/** Backdrop colors an admin can give a category; the key is stored on ProductCategory.color. */
export const CATEGORY_COLORS = {
  orange: { label: 'Cam', tint: 'from-orange-100 via-amber-50 to-rose-50 dark:from-orange-500/15 dark:via-amber-500/5 dark:to-rose-500/10', dot: 'bg-orange-400' },
  sky: { label: 'Xanh dương', tint: 'from-sky-100 via-indigo-50 to-violet-50 dark:from-sky-500/15 dark:via-indigo-500/5 dark:to-violet-500/10', dot: 'bg-sky-400' },
  emerald: { label: 'Xanh lá', tint: 'from-emerald-100 via-teal-50 to-lime-50 dark:from-emerald-500/15 dark:via-teal-500/5 dark:to-lime-500/10', dot: 'bg-emerald-400' },
  violet: { label: 'Tím', tint: 'from-violet-100 via-fuchsia-50 to-pink-50 dark:from-violet-500/15 dark:via-fuchsia-500/5 dark:to-pink-500/10', dot: 'bg-violet-400' },
  rose: { label: 'Hồng', tint: 'from-rose-100 via-pink-50 to-orange-50 dark:from-rose-500/15 dark:via-pink-500/5 dark:to-orange-500/10', dot: 'bg-rose-400' },
  amber: { label: 'Vàng', tint: 'from-amber-100 via-yellow-50 to-orange-50 dark:from-amber-500/15 dark:via-yellow-500/5 dark:to-orange-500/10', dot: 'bg-amber-400' },
  teal: { label: 'Xanh ngọc', tint: 'from-teal-100 via-cyan-50 to-sky-50 dark:from-teal-500/15 dark:via-cyan-500/5 dark:to-sky-500/10', dot: 'bg-teal-400' },
  zinc: { label: 'Xám', tint: 'from-zinc-100 via-stone-50 to-amber-50 dark:from-white/10 dark:via-white/[0.03] dark:to-amber-500/5', dot: 'bg-zinc-400' },
} as const;
export type CategoryColor = keyof typeof CATEGORY_COLORS;
export const isCategoryColor = (c: string): c is CategoryColor => Object.hasOwn(CATEGORY_COLORS, c);
export const categoryTint = (color: string) => (isCategoryColor(color) ? CATEGORY_COLORS[color] : CATEGORY_COLORS.zinc).tint;

/** A category as shown to buyers and sellers. */
export type CategoryOption = { slug: string; label: string; color: string };
export const FALLBACK_CATEGORY_LABEL = 'Khác';

export const CATEGORY_LABEL_MAX = 40;
export const CATEGORY_SLUG_MAX = 40;
export const isCategorySlug = (s: string) => s.length <= CATEGORY_SLUG_MAX && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(s);

/** Lowercase ASCII slug from a Vietnamese label: "Sách điện tử" → "sach-dien-tu". */
export const categorySlugFrom = (label: string) => label
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'd')
  .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, CATEGORY_SLUG_MAX).replace(/-+$/, '');

export const TITLE_MAX = 80;
export const SUMMARY_MAX = 200;
export const DESCRIPTION_MAX = 20_000;
export const GUIDE_MAX = 20_000;
export const VERSION_MAX = 20;
export const MAX_FILES = 10;
export const TRIAL_DAYS_MAX = 90;
export const FILE_MAX_BYTES = 100 * 1024 * 1024;
export const MAX_CART_ITEMS = 20;
/** Unreported transfers are cancelled after this long; an admin can still confirm a late payment. */
export const ORDER_HOLD_HOURS = 24;

export type ProductInput = {
  title: string;
  summary: string;
  description: string;
  category: string;
  price: number;
  /** Full tier price (with every future update), or null for a single tier. */
  fullPrice: number | null;
  /** Free trial length in days for products that check their license (/api/shop/license); null = none. */
  trialDays: number | null;
  coverImage: string | null;
  version: string;
  installGuide: string;
  privateLink: string;
};

/** What a search result says about a product: its summary, then price and trial while they fit in what Google shows. */
export function searchDescription(p: Pick<ProductInput, 'summary' | 'price' | 'fullPrice' | 'trialDays'>, max = 160): string {
  const summary = p.summary.trim().replace(/([^.!?…])$/, '$1.');
  const price = p.price > 0 ? `Giá ${p.fullPrice !== null ? 'từ ' : ''}${formatVnd(p.price)}` : 'Tải miễn phí';
  const extras = [p.trialDays ? `${price}, dùng thử ${p.trialDays} ngày.` : null, `${price}.`];
  return extras.map(e => e && `${summary} ${e}`).find(t => t && t.length <= max) ?? p.summary.trim();
}

export type ParsedProduct = Omit<ProductInput, 'version' | 'installGuide' | 'privateLink'> & {
  version: string | null;
  installGuide: string | null;
  privateLink: string | null;
};

const isHttps = (value: string) => {
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
};

/** Cover images come from our own upload endpoint (local `/uploads/…` or an https storage URL). */
const isImageUrl = (value: string) => value.startsWith('/uploads/') || isHttps(value);

/** Validate untrusted product input (e.g. from the seller's form). */
export function parseProductInput(input: unknown): { ok: true; product: ParsedProduct } | { ok: false; error: string } {
  const v = (input ?? {}) as Record<string, unknown>;
  const text = (key: string) => (typeof v[key] === 'string' ? (v[key] as string).trim() : '');
  const title = text('title').replace(/\s+/g, ' ');
  const summary = text('summary').replace(/\s+/g, ' ');
  const description = text('description');
  const category = text('category');
  const version = text('version');
  const installGuide = text('installGuide');
  const privateLink = text('privateLink');
  const coverImage = text('coverImage');
  const price = v.price;
  const fullPrice = v.fullPrice ?? null;
  const trialDays = v.trialDays ?? null;

  if (title.length < 3) return { ok: false, error: 'Tên sản phẩm cần ít nhất 3 ký tự' };
  if (title.length > TITLE_MAX) return { ok: false, error: `Tên sản phẩm tối đa ${TITLE_MAX} ký tự` };
  if (summary.length < 10) return { ok: false, error: 'Mô tả ngắn cần ít nhất 10 ký tự' };
  if (summary.length > SUMMARY_MAX) return { ok: false, error: `Mô tả ngắn tối đa ${SUMMARY_MAX} ký tự` };
  if (description.length > DESCRIPTION_MAX) return { ok: false, error: 'Mô tả chi tiết quá dài' };
  if (!isCategorySlug(category)) return { ok: false, error: 'Hãy chọn danh mục' };
  if (!Number.isInteger(price) || (price as number) < 0 || (price as number) > PRICE_MAX) return { ok: false, error: 'Giá không hợp lệ' };
  if ((price as number) > 0 && (price as number) < PRICE_MIN) return { ok: false, error: `Giá tối thiểu ${PRICE_MIN.toLocaleString('vi-VN')}đ (hoặc 0 để miễn phí)` };
  if (fullPrice !== null) {
    if (!Number.isInteger(fullPrice) || (fullPrice as number) > PRICE_MAX || (fullPrice as number) < PRICE_MIN) return { ok: false, error: `Giá gói Full tối thiểu ${PRICE_MIN.toLocaleString('vi-VN')}đ` };
    if ((fullPrice as number) <= (price as number)) return { ok: false, error: 'Giá gói Full phải cao hơn giá gói Thường' };
  }
  if (trialDays !== null && (!Number.isInteger(trialDays) || (trialDays as number) < 1 || (trialDays as number) > TRIAL_DAYS_MAX)) return { ok: false, error: `Số ngày dùng thử từ 1 đến ${TRIAL_DAYS_MAX}` };
  if (version.length > VERSION_MAX) return { ok: false, error: `Phiên bản tối đa ${VERSION_MAX} ký tự` };
  if (installGuide.length > GUIDE_MAX) return { ok: false, error: 'Hướng dẫn cài đặt quá dài' };
  if (privateLink && (privateLink.length > 500 || !isHttps(privateLink))) return { ok: false, error: 'Link riêng phải là đường dẫn https:// hợp lệ' };
  if (coverImage && (coverImage.length > 1000 || !isImageUrl(coverImage))) return { ok: false, error: 'Ảnh bìa không hợp lệ' };

  return {
    ok: true,
    product: {
      title, summary, description, category, price: price as number, fullPrice: fullPrice as number | null,
      trialDays: (price as number) > 0 || fullPrice !== null ? trialDays as number | null : null, coverImage: coverImage || null,
      version: version || null, installGuide: installGuide || null, privateLink: privateLink || null,
    },
  };
}

/** What a product still needs before it can be published, or null when it's ready. */
/** "20:15 31/12/2026", Vietnam time. */
export const trialEnd = (iso: string) => new Date(iso).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Asia/Ho_Chi_Minh' });

/** login: sign in first. ready: may download, not run yet (the days start on the first run). */
export type TrialState = 'login' | 'ready' | 'active' | 'ended';

/** Where a viewer who has not bought the product stands with its trial; null = it has none right now. */
export function trialState(p: { trialDays: number | null; onSale: boolean }, signedIn: boolean, endsAt: Date | null, now = Date.now()): TrialState | null {
  if (!p.trialDays || !p.onSale) return null;
  if (!signedIn) return 'login';
  if (!endsAt) return 'ready';
  return endsAt.getTime() > now ? 'active' : 'ended';
}

export function publishBlocker(p: { description: string; price: number; fullPrice?: number | null; files: number; installGuide: string | null; privateLink: string | null }, paymentReady: boolean) {
  if (p.description.trim().length < 30) return 'Hãy viết mô tả chi tiết (ít nhất 30 ký tự).';
  if (p.files === 0 && !p.installGuide && !p.privateLink) return 'Hãy thêm file, hướng dẫn cài đặt hoặc link riêng để người mua nhận được sản phẩm.';
  if ((p.price > 0 || !!p.fullPrice) && !paymentReady) return 'Hệ thống chưa có tài khoản nhận tiền nên chưa bán được sản phẩm có phí.';
  return null;
}

export const formatBytes = (n: number) =>
  n >= 1024 * 1024 ? `${(n / 1024 / 1024).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;

/* ── Releases ─────────────────────────────────────────────── */

export const RELEASE_NOTES_MAX = 2000;

/** "v1.2.0" and "1.2.0" are the same version; stored without the "v". */
export const normalizeVersion = (v: string) => v.trim().replace(/^v(?=\d)/i, '');

/** Validate a new release: a fresh version label plus short notes on what changed. */
export function parseReleaseInput(input: unknown, existing: string[]): { ok: true; version: string; notes: string } | { ok: false; error: string } {
  const v = (input ?? {}) as Record<string, unknown>;
  const version = normalizeVersion(typeof v.version === 'string' ? v.version : '');
  const notes = typeof v.notes === 'string' ? v.notes.trim() : '';
  if (!version) return { ok: false, error: 'Hãy nhập số phiên bản, ví dụ 1.1.0' };
  if (version.length > VERSION_MAX || !/^[0-9A-Za-z][0-9A-Za-z.\-+ ]*$/.test(version)) return { ok: false, error: 'Phiên bản chỉ gồm chữ, số và dấu . - + (tối đa 20 ký tự)' };
  if (existing.some(e => e.toLowerCase() === version.toLowerCase())) return { ok: false, error: `Bản ${version} đã được phát hành, hãy dùng số khác` };
  if (notes.length < 5) return { ok: false, error: 'Hãy viết vài dòng về những gì thay đổi' };
  if (notes.length > RELEASE_NOTES_MAX) return { ok: false, error: `Ghi chú tối đa ${RELEASE_NOTES_MAX} ký tự` };
  return { ok: true, version, notes };
}

/** A sensible next version to prefill: bump the last number ("1.2.0" → "1.2.1"), else empty. */
export function suggestNextVersion(current: string | null) {
  const m = current && normalizeVersion(current).match(/^(.*?)(\d+)$/);
  return m ? `${m[1]}${Number(m[2]) + 1}` : '';
}

/* ── Tiers ────────────────────────────────────────────────── */

export type Tier = 'STANDARD' | 'FULL';

/** Order line title, so receipts, admin tables and earnings say which tier was sold. */
export function tierTitle(title: string, tiered: boolean, tier: Tier, upgrade: boolean) {
  if (!tiered) return title;
  return upgrade ? `${title} (nâng cấp lên Full)` : `${title} (${tier === 'FULL' ? 'Full' : 'Thường'})`;
}

/** Upgrade price: the Full price minus what the Standard purchase cost (never negative). */
export const upgradePrice = (fullPrice: number, paidForStandard: number) => Math.max(0, fullPrice - paidForStandard);
