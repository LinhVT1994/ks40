/**
 * Consultation packages ("Hỏi nhanh · 30 phút · 199k"): what readers can book. Pure functions — safe on
 * server and client. Availability windows may limit which packages they take via `packageIds`.
 */
import { PRICE_MAX, formatVnd } from './payment';
import type { DateOverrides, DateWindow, WeeklySlot } from './slots';

export type ConsultationPackage = {
  id: string;
  name: string;
  durationMin: number;
  /** VND; 0 = free. */
  price: number;
  description?: string;
  /** Hidden from readers when false (existing bookings are unaffected). */
  active: boolean;
};

export const PACKAGE_DURATIONS = [15, 30, 45, 60, 90] as const;
export const MAX_PACKAGES = 6;
export const PACKAGE_NAME_MAX = 40;
export const PACKAGE_DESCRIPTION_MAX = 160;
/** Smallest paid price; anything below is either 0 (free) or a typo. */
export const PRICE_MIN = 10_000;
const ID = /^[a-z0-9]{1,16}$/;

export function newPackageId() {
  return Math.random().toString(36).slice(2, 10) || 'p';
}

/** Validate untrusted packages (e.g. from a form). Returns a normalized copy or an error message. */
export function parsePackages(input: unknown): { ok: true; packages: ConsultationPackage[] } | { ok: false; error: string } {
  if (!Array.isArray(input)) return { ok: false, error: 'Danh sách gói không hợp lệ' };
  if (input.length > MAX_PACKAGES) return { ok: false, error: `Tối đa ${MAX_PACKAGES} gói` };
  const packages: ConsultationPackage[] = [];
  for (const raw of input) {
    const { id, name, durationMin, price, description, active } = (raw ?? {}) as Record<string, unknown>;
    if (typeof id !== 'string' || !ID.test(id)) return { ok: false, error: 'Mã gói không hợp lệ' };
    if (packages.some(p => p.id === id)) return { ok: false, error: 'Mã gói bị trùng' };
    const cleanName = typeof name === 'string' ? name.trim().replace(/\s+/g, ' ') : '';
    if (!cleanName) return { ok: false, error: 'Hãy đặt tên cho gói' };
    if (cleanName.length > PACKAGE_NAME_MAX) return { ok: false, error: `Tên gói tối đa ${PACKAGE_NAME_MAX} ký tự` };
    if (!PACKAGE_DURATIONS.includes(durationMin as (typeof PACKAGE_DURATIONS)[number])) return { ok: false, error: 'Thời lượng gói không hợp lệ' };
    if (!Number.isInteger(price) || (price as number) < 0 || (price as number) > PRICE_MAX) return { ok: false, error: 'Giá gói không hợp lệ' };
    if ((price as number) > 0 && (price as number) < PRICE_MIN) return { ok: false, error: `Giá tối thiểu ${formatVnd(PRICE_MIN)} (hoặc 0 để miễn phí)` };
    const cleanDescription = typeof description === 'string' ? description.trim() : '';
    if (cleanDescription.length > PACKAGE_DESCRIPTION_MAX) return { ok: false, error: `Mô tả gói tối đa ${PACKAGE_DESCRIPTION_MAX} ký tự` };
    packages.push({
      id, name: cleanName, durationMin: durationMin as number, price: price as number,
      ...(cleanDescription && { description: cleanDescription }), active: active !== false,
    });
  }
  return { ok: true, packages };
}

type Windows = { weeklySlots: WeeklySlot[]; overrides: DateOverrides };

/** Keep only package ids that still exist; a window left with none (or all of them) takes every package. */
function prune<W extends DateWindow | WeeklySlot>(w: W, ids: Set<string>): W {
  const { packageIds, ...rest } = w;
  const kept = (packageIds ?? []).filter(id => ids.has(id));
  return (kept.length > 0 && kept.length < ids.size ? { ...rest, packageIds: kept } : rest) as W;
}

export function pruneWindowPackages({ weeklySlots, overrides }: Windows, packages: ConsultationPackage[]): Windows {
  const ids = new Set(packages.map(p => p.id));
  return {
    weeklySlots: weeklySlots.map(w => prune(w, ids)),
    overrides: Object.fromEntries(Object.entries(overrides).map(([k, list]) => [k, list.map(w => prune(w, ids))])),
  };
}

/**
 * Settings saved before packages existed: one package per session length in use (at the old single
 * price), and windows that had their own length are tied to the matching package. Windows lose their
 * legacy `durationMin`. With stored packages, windows are returned as they are.
 */
export function resolvePackages(stored: ConsultationPackage[], legacy: { durationMin: number; price: number }, windows: Windows): Windows & { packages: ConsultationPackage[] } {
  if (stored.length > 0) return { packages: stored, ...windows };
  const all = [...windows.weeklySlots, ...Object.values(windows.overrides).flat()];
  const durations = [...new Set([legacy.durationMin, ...all.map(w => w.durationMin ?? legacy.durationMin)])]
    .filter(d => PACKAGE_DURATIONS.includes(d as (typeof PACKAGE_DURATIONS)[number]))
    .sort((a, b) => a - b);
  const name = (d: number) => (durations.length > 1 ? `Tư vấn ${d} phút` : 'Buổi tư vấn');
  const packages = durations.map(d => ({ id: `d${d}`, name: name(d), durationMin: d, price: legacy.price, active: true }));
  const tie = <W extends DateWindow | WeeklySlot>({ durationMin, ...w }: W): W =>
    (durations.length > 1 ? { ...w, packageIds: [`d${durationMin ?? legacy.durationMin}`] } : w) as W;
  return {
    packages,
    weeklySlots: windows.weeklySlots.map(tie),
    overrides: Object.fromEntries(Object.entries(windows.overrides).map(([k, list]) => [k, list.map(tie)])),
  };
}

/** "Miễn phí", "199.000đ" or "từ 199.000đ" for a set of packages. */
export function priceSummary(packages: Pick<ConsultationPackage, 'price'>[]) {
  if (packages.length === 0) return '';
  const prices = packages.map(p => p.price);
  const min = Math.min(...prices);
  if (Math.max(...prices) === 0) return 'Miễn phí';
  if (min === Math.max(...prices)) return formatVnd(min);
  return `từ ${formatVnd(min)}`;
}

/** Platform share of a price for a fee in percent (rounded to the đồng, never above the price). */
export const platformFee = (price: number, percent: number) => Math.min(price, Math.max(0, Math.round((price * percent) / 100)));
