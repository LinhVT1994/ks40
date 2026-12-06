import Link from 'next/link';
import { ArrowUpRight, Brain, ShieldAlert } from 'lucide-react';
import { cn } from '@/lib/utils';
import { brainOrigin } from '@/features/brain/lib/host';

/** Pieces shared by the Studio → Brain pages. Plain server components. */

export const PAGE = 'mx-auto w-full max-w-[1400px] flex-1 p-4 md:p-6 lg:p-8 space-y-6';
export const CARD = 'ui-admin-card';
export const ROW = 'flex items-center gap-4 px-5 py-3';
export const EMPTY = 'px-5 py-12 text-center text-sm text-muted';

/**
 * "Xem trong Brain": the admin page of the Brain app (every user's Brain, or one user's with `user`).
 * On brain.lenote.dev when Brain has its own host, else /brain/admin on this site.
 */
export function OpenInBrain({ user, className }: { user?: string; className?: string }) {
  const path = `/admin${user ? `?user=${encodeURIComponent(user)}` : ''}`;
  const origin = brainOrigin();
  return (
    <a href={origin ? `${origin}${path}` : `/brain${path}`} title="Mở trang Quản trị trong Lenote Brain"
      className={cn('inline-flex h-10 items-center gap-1.5 rounded-full border border-card-line px-4 text-sm font-medium text-ink transition hover:bg-ink/[0.05]', className)}>
      <Brain className="h-4 w-4 text-violet-500" aria-hidden="true" /> Xem trong Brain <ArrowUpRight className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
    </a>
  );
}

/** A link to `base` with some query values changed; undefined/"" drops a value. */
export function hrefWith(base: string, current: Record<string, string | undefined>, change: Record<string, string | undefined>) {
  const next = { ...current, ...change };
  const sp = new URLSearchParams(Object.entries(next).filter(([, v]) => v) as [string, string][]);
  const s = sp.toString();
  return s ? `${base}?${s}` : base;
}

export function Tabs({ tabs, active, href }: { tabs: readonly { id: string; label: string; count?: number }[]; active: string; href: (id: string) => string }) {
  return (
    <nav className="flex gap-1 overflow-x-auto border-b border-card-line" aria-label="Mục">
      {tabs.map(t => (
        <Link key={t.id} href={href(t.id)} aria-current={t.id === active ? 'page' : undefined}
          className={cn('-mb-px whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium transition-colors',
            t.id === active ? 'border-primary text-ink' : 'border-transparent text-muted hover:text-ink')}>
          {t.label}{t.count !== undefined && <span className="ml-1.5 text-xs text-muted">{t.count.toLocaleString('vi-VN')}</span>}
        </Link>
      ))}
    </nav>
  );
}

/** Reminder that what the admin opens here is private data, and that it is logged. */
export function PrivacyNote() {
  return (
    <p className="flex items-start gap-2 rounded-2xl bg-amber-500/10 px-4 py-3 text-[13px] text-amber-800 dark:text-amber-300">
      <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      Đây là dữ liệu riêng của người dùng. Mỗi lần xem, tải hay sửa/xoá đều được ghi vào Nhật ký hoạt động với tên của bạn.
    </p>
  );
}

/** "Trang trước / Trang sau" as links, for cursor-paged lists. */
export function CursorPager({ next, href }: { next: string | null; href: (cursor: string | undefined) => string }) {
  if (!next) return null;
  return (
    <div className="flex justify-end px-5 py-3">
      <Link href={href(next)} className="text-sm font-medium text-primary hover:underline">Xem tiếp →</Link>
    </div>
  );
}

export function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className={cn(CARD, 'px-5 py-4')}>
      <p className="text-xs font-medium text-muted">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums text-ink">{value}</p>
      {sub && <p className="mt-0.5 text-xs text-muted">{sub}</p>}
    </div>
  );
}
