import Link from 'next/link';
import { ArrowLeft, UserPlus, CalendarDays, ArrowDownRight, ArrowUpRight, Bookmark, ChevronRight, Eye, Heart, MessageSquare, Monitor, Pin, Smartphone, Star, Tablet, Users } from 'lucide-react';
import { cn } from '@/lib/utils';
import { sourceLabel } from '@/lib/traffic-source';
import type { AnalyticsRange, ArticlePerformance, WriterAnalytics } from '@/features/member/server/analytics';
import { ANALYTICS_RANGES } from '@/features/member/server/analytics';

const num = (n: number) => n.toLocaleString('vi-VN');
const pct = (x: number) => `${Math.round(x * 100)}%`;
const href = (days: AnalyticsRange, article?: string) => `/analytics?days=${days}${article ? `&article=${article}` : ''}`;

const DEVICE: Record<string, { label: string; icon: React.ElementType }> = {
  desktop: { label: 'Máy tính', icon: Monitor },
  mobile: { label: 'Điện thoại', icon: Smartphone },
  tablet: { label: 'Máy tính bảng', icon: Tablet },
};

function Tile({ label, value, icon: Icon, sub, className }: { label: string; value: string; icon: React.ElementType; sub?: React.ReactNode; className?: string }) {
  return (
    <div className={cn('ui-panel rounded-3xl px-5 py-4', className)}>
      <p className="flex items-center gap-1.5 text-[13px] font-medium text-muted"><Icon className="h-4 w-4" aria-hidden="true" /> {label}</p>
      <p className="mt-2 text-[1.75rem] font-semibold leading-none tracking-tight text-ink tabular-nums md:text-[2rem]">{value}</p>
      {sub && <p className="mt-2 text-xs text-muted">{sub}</p>}
    </div>
  );
}

/** Change against the previous period of the same length. */
function Delta({ now, before }: { now: number; before: number }) {
  if (before === 0) return now > 0 ? <>Kỳ trước chưa có lượt nào</> : <>Chưa có lượt xem</>;
  const change = (now - before) / before;
  const up = change >= 0;
  const Icon = up ? ArrowUpRight : ArrowDownRight;
  return (
    <span className="inline-flex items-center gap-0.5">
      <Icon className={cn('h-3.5 w-3.5', up ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400')} aria-hidden="true" />
      <span className="font-medium text-ink">{up ? '+' : '−'}{Math.abs(Math.round(change * 100))}%</span>&nbsp;so với kỳ trước
    </span>
  );
}

/** Daily views: one brand-blue series, thin rounded bars on a quiet baseline, a tooltip per day on hover or focus. */
function DailyChart({ daily }: { daily: WriterAnalytics['daily'] }) {
  const max = Math.max(...daily.map(d => d.views));
  if (max === 0) {
    return <p className="flex h-48 items-center justify-center text-center text-sm text-muted">Chưa có lượt xem nào trong khoảng này.<br />Số liệu được ghi từ khi tính năng theo dõi lượt truy cập bắt đầu chạy.</p>;
  }
  const top = Math.max(4, Math.ceil(max / 4) * 4);
  const ticks = [top, top / 2, 0];
  const labelEvery = Math.ceil(daily.length / 6);

  return (
    <div className="flex gap-3">
      <div className="relative h-48 w-7 shrink-0 text-right text-[11px] tabular-nums text-muted" aria-hidden="true">
        {ticks.map(t => <span key={t} className="absolute right-0 translate-y-1/2 leading-none" style={{ bottom: `${(t / top) * 100}%` }}>{num(t)}</span>)}
      </div>
      <div className="min-w-0 flex-1">
        <div className="relative h-48">
          {ticks.map(t => <div key={t} className="absolute inset-x-0 border-t border-ink/[0.07]" style={{ bottom: `${(t / top) * 100}%` }} aria-hidden="true" />)}
          <ol className="absolute inset-0 flex items-end gap-[2px]">
            {daily.map((d, i) => (
              <li key={d.date} tabIndex={0} aria-label={`${d.label}: ${num(d.views)} lượt xem, ${num(d.visitors)} người đọc`}
                className="group/bar relative flex h-full flex-1 items-end justify-center outline-none">
                <span className="block w-full max-w-[18px] rounded-t-[4px] bg-[var(--color-brand)] transition-opacity group-hover/bar:opacity-80"
                  style={{ height: d.views ? `max(2px, ${(d.views / top) * 100}%)` : 0 }} />
                <span role="tooltip" className={cn('ui-glass-popover pointer-events-none absolute bottom-full z-10 mb-2 hidden whitespace-nowrap',
                  // keep the tooltip inside the card at both ends of the chart
                  i < daily.length * 0.2 ? 'left-0' : i > daily.length * 0.8 ? 'right-0' : 'left-1/2 -translate-x-1/2',
                  ' rounded-xl px-3 py-2 text-xs text-ink group-hover/bar:block group-focus/bar:block')}>
                  <span className="block font-semibold">{d.label}</span>
                  <span className="block tabular-nums text-muted">{num(d.views)} lượt xem · {num(d.visitors)} người</span>
                </span>
              </li>
            ))}
          </ol>
        </div>
        <div className="mt-2 flex text-[11px] tabular-nums text-muted" aria-hidden="true">
          {daily.map((d, i) => <span key={d.date} className="flex-1 text-center">{i % labelEvery === 0 ? d.label : ''}</span>)}
        </div>
      </div>
    </div>
  );
}

function ShareList({ rows, empty }: { rows: { key: string; label: string; icon?: React.ElementType; value: number }[]; empty: string }) {
  const total = rows.reduce((n, r) => n + r.value, 0);
  if (total === 0) return <p className="text-sm text-muted">{empty}</p>;
  return (
    <ul className="space-y-3">
      {rows.map(r => (
        <li key={r.key} className="flex items-center gap-3 text-sm">
          {r.icon && <r.icon className="h-4 w-4 shrink-0 text-muted" aria-hidden="true" />}
          <span className="w-28 min-w-0 truncate text-ink">{r.label}</span>
          <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-ink/[0.07]"><span className="block h-full rounded-full bg-[var(--color-brand)]" style={{ width: pct(r.value / total) }} /></span>
          <span className="w-10 text-right tabular-nums text-muted">{pct(r.value / total)}</span>
        </li>
      ))}
    </ul>
  );
}

function ArticleRows({ articles, days }: { articles: ArticlePerformance[]; days: AnalyticsRange }) {
  const maxViews = Math.max(1, ...articles.map(a => a.views));
  return (
    <section className="ui-panel overflow-hidden rounded-3xl" aria-labelledby="per-article">
      <div className="flex items-baseline justify-between gap-3 px-5 pb-3 pt-5 md:px-6">
        <h2 id="per-article" className="text-lg font-semibold text-ink">Từng bài viết</h2>
        <span className="text-xs text-muted">Xếp theo lượt xem {days} ngày</span>
      </div>
      <div className="hidden grid-cols-[minmax(0,1fr)_88px_88px_72px_72px_72px_88px_20px] gap-3 border-y border-ink/[0.06] px-6 py-2 text-xs text-muted md:grid">
        <span>Bài viết</span><span className="text-right">Lượt xem</span><span className="text-right">Người đọc</span><span className="text-right">Đăng ký</span>
        <span className="text-right">Thích</span><span className="text-right">Bình luận</span><span className="text-right">Đọc hết</span><span />
      </div>
      <ul className="divide-y divide-ink/[0.06]">
        {articles.map(a => (
          <li key={a.id}>
            <Link href={href(days, a.id)} className="group grid grid-cols-[minmax(0,1fr)_20px] items-center gap-3 px-5 py-3.5 transition-colors hover:bg-ink/[0.03] md:grid-cols-[minmax(0,1fr)_88px_88px_72px_72px_72px_88px_20px] md:px-6">
              <span className="min-w-0">
                <span className="flex items-center gap-1.5 text-xs text-muted">
                  {a.pinned && <Pin className="h-3 w-3 text-[var(--color-primary)]" aria-label="Đã ghim" />}
                  <span className="truncate">{a.topic.label}</span>
                </span>
                <span className="mt-0.5 block truncate text-[15px] font-medium text-ink">{a.title}</span>
                <span className="mt-1.5 block h-1 overflow-hidden rounded-full bg-ink/[0.06] md:hidden"><span className="block h-full rounded-full bg-[var(--color-brand)]" style={{ width: pct(a.views / maxViews) }} /></span>
                <span className="mt-1.5 flex flex-wrap gap-x-3 text-xs tabular-nums text-muted md:hidden">
                  <span>{num(a.views)} lượt xem</span>{a.signups > 0 && <span>{num(a.signups)} đăng ký</span>}<span>{num(a.likes)} thích</span><span>{num(a.comments)} bình luận</span>
                  {a.completion !== null && <span>{pct(a.completion)} đọc hết</span>}
                </span>
              </span>
              <span className="hidden text-right text-sm font-semibold tabular-nums text-ink md:block">{num(a.views)}</span>
              <span className="hidden text-right text-sm tabular-nums text-ink md:block">{num(a.visitors)}</span>
              <span className="hidden text-right text-sm tabular-nums text-ink md:block">{num(a.signups)}</span>
              <span className="hidden text-right text-sm tabular-nums text-ink md:block">{num(a.likes)}</span>
              <span className="hidden text-right text-sm tabular-nums text-ink md:block">{num(a.comments)}</span>
              <span className="hidden text-right text-sm tabular-nums text-ink md:block">{a.completion === null ? '—' : pct(a.completion)}</span>
              <ChevronRight className="h-4 w-4 text-muted/60 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default function WriterAnalyticsView({ data }: { data: WriterAnalytics }) {
  const { totals, focus, days } = data;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          {focus ? (
            <>
              <Link href={href(days)} className="inline-flex items-center gap-1 text-sm font-medium text-[var(--color-primary)] hover:underline"><ArrowLeft className="h-4 w-4" /> Tất cả bài viết</Link>
              <h1 className="mt-2 text-2xl font-semibold tracking-tight text-ink md:text-3xl">{focus.title}</h1>
              <Link href={`/article/${focus.slug}`} className="mt-1 inline-block text-sm text-muted hover:text-ink">Xem bài viết →</Link>
            </>
          ) : (
            <>
              <p className="ui-eyebrow mb-2">Người viết</p>
              <h1 className="text-3xl font-semibold tracking-tight text-ink md:text-[2.5rem] md:leading-tight">Hiệu suất bài viết</h1>
              <p className="mt-1.5 text-[15px] text-muted">Lượt xem, người đọc và tương tác trên {num(data.articles.length)} bài đã đăng của bạn.</p>
            </>
          )}
        </div>
        <nav aria-label="Khoảng thời gian" className="ui-segmented">
          {ANALYTICS_RANGES.map(d => (
            <Link key={d} href={href(d, focus?.id)} aria-current={d === days ? 'page' : undefined} className={d === days ? 'is-active' : undefined}>{d} ngày</Link>
          ))}
        </nav>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-5 xl:grid-cols-5">
        <Tile className="col-span-2 md:col-span-1" label="Lượt xem" value={num(totals.views)} icon={Eye} sub={<Delta now={totals.views} before={totals.previousViews} />} />
        <Tile label="Người đọc" value={num(totals.visitors)} icon={Users} sub="Đếm theo trình duyệt" />
        <Tile label="Đăng ký mới" value={num(totals.signups)} icon={UserPlus}
          sub={totals.visitors > 0 ? <>{pct(totals.signups / totals.visitors)} người đọc tạo tài khoản</> : 'Từ người đọc chưa có tài khoản'} />
        <Tile label="Lượt thích" value={num(totals.likes)} icon={Heart} sub={<>{num(totals.bookmarks)} lượt lưu</>} />
        <Tile label="Bình luận" value={num(totals.comments)} icon={MessageSquare} sub={`Trong ${days} ngày`} />
      </div>

      {focus && (
        <div className="grid grid-cols-2 gap-3 md:gap-5 xl:grid-cols-4">
          <Tile label="Tổng lượt xem" value={num(focus.totalViews)} icon={Eye} sub="Từ khi đăng" />
          <Tile label="Đọc hết bài" value={focus.completion === null ? '—' : pct(focus.completion)} icon={Bookmark} sub={`${num(focus.readers)} người đã mở khi đăng nhập`} />
          <Tile label="Đánh giá" value={focus.rating === null ? '—' : focus.rating.toFixed(1)} icon={Star} sub={`${num(focus.ratingCount)} lượt đánh giá`} />
          <Tile label="Đăng ngày" value={focus.publishedAt ? new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: '2-digit', timeZone: 'Asia/Ho_Chi_Minh' }).format(focus.publishedAt) : '—'} icon={CalendarDays}
            sub={focus.publishedAt ? new Intl.DateTimeFormat('vi-VN', { year: 'numeric', timeZone: 'Asia/Ho_Chi_Minh' }).format(focus.publishedAt) : undefined} />
        </div>
      )}

      <section className="ui-panel rounded-3xl p-5 md:p-6" aria-labelledby="daily-views">
        <h2 id="daily-views" className="mb-5 text-lg font-semibold text-ink">Lượt xem theo ngày</h2>
        <DailyChart daily={data.daily} />
      </section>

      {!focus && <ArticleRows articles={data.articles} days={days} />}

      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <section className="ui-panel rounded-3xl p-5 md:p-6"><h2 className="mb-4 text-lg font-semibold text-ink">Nguồn truy cập</h2>
          <ShareList empty="Chưa có lượt nào đến từ trang khác hay từ link gắn nguồn." rows={data.referrers.map(r => ({ key: r.host, label: sourceLabel(r.host), value: r.visits }))} /></section>
        <section className="ui-panel rounded-3xl p-5 md:p-6"><h2 className="mb-4 text-lg font-semibold text-ink">Thiết bị</h2>
          <ShareList empty="Chưa có dữ liệu." rows={data.devices.map(d => ({ key: d.device, label: DEVICE[d.device]?.label ?? d.device, icon: DEVICE[d.device]?.icon ?? Monitor, value: d.views }))} /></section>
      </div>
    </div>
  );
}
