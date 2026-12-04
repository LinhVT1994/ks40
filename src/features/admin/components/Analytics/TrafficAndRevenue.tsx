import { Eye, Monitor, Smartphone, Tablet, Users, Wallet, Store, CalendarClock, Landmark, Clock } from 'lucide-react';
import type { RevenueAnalytics, TrafficAnalytics } from '@/features/admin/actions/analytics';
import { sourceLabel } from '@/lib/traffic-source';

const card = 'bg-white dark:bg-slate-950 border border-zinc-200 dark:border-white/5 rounded-3xl p-6 md:p-8 shadow-sm';
const num = (n: number) => n.toLocaleString('vi-VN');
const vnd = (n: number) => `${n.toLocaleString('vi-VN')} ₫`;
const shortVnd = (n: number) => new Intl.NumberFormat('vi-VN', { notation: 'compact', maximumFractionDigits: 1 }).format(n);

function SectionTitle({ title, hint }: { title: string; hint: string }) {
  return (
    <div className="mb-6">
      <h2 className="text-2xl font-semibold tracking-tight text-zinc-800 dark:text-white">{title}</h2>
      <p className="mt-1 text-sm text-zinc-500 dark:text-slate-400">{hint}</p>
    </div>
  );
}

function Stat({ label, value, sub, icon }: { label: string; value: string; sub?: string; icon: React.ReactNode }) {
  return (
    <div className={`${card} !p-6`}>
      <div className="flex items-center justify-between text-zinc-500 dark:text-slate-400">
        <span className="text-sm font-medium">{label}</span>
        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-zinc-100 dark:bg-white/5">{icon}</span>
      </div>
      <p className="mt-3 text-3xl font-semibold tabular-nums tracking-tight text-zinc-800 dark:text-white">{value}</p>
      {sub && <p className="mt-1 text-xs text-zinc-500 dark:text-slate-400">{sub}</p>}
    </div>
  );
}

function BarList({ rows, empty }: { rows: { label: string; value: number; sub?: string }[]; empty: string }) {
  const max = Math.max(1, ...rows.map(r => r.value));
  if (rows.length === 0) return <p className="py-6 text-sm text-zinc-500">{empty}</p>;
  return (
    <ul className="space-y-2">
      {rows.map(r => (
        <li key={r.label} className="relative overflow-hidden rounded-xl px-3 py-2">
          <div className="absolute inset-y-0 left-0 rounded-xl bg-primary/10" style={{ width: `${(r.value / max) * 100}%` }} />
          <div className="relative flex items-center justify-between gap-3 text-sm">
            <span className="min-w-0 truncate font-medium text-zinc-700 dark:text-slate-200">{r.label}</span>
            <span className="shrink-0 tabular-nums text-zinc-500">{r.sub ?? num(r.value)}</span>
          </div>
        </li>
      ))}
    </ul>
  );
}

/* ─── Traffic ──────────────────────────────────────────────────── */

const DEVICE: Record<string, { label: string; icon: React.ReactNode }> = {
  desktop: { label: 'Máy tính', icon: <Monitor className="h-4 w-4" /> },
  mobile: { label: 'Điện thoại', icon: <Smartphone className="h-4 w-4" /> },
  tablet: { label: 'Máy tính bảng', icon: <Tablet className="h-4 w-4" /> },
};

export function TrafficSection({ data }: { data: TrafficAnalytics }) {
  const max = Math.max(1, ...data.daily.map(d => d.views));
  const totalDevices = data.devices.reduce((n, d) => n + d.views, 0) || 1;
  const perVisitor = data.visitors ? (data.views / data.visitors).toFixed(1) : '0';

  return (
    <section>
      <SectionTitle title="Lượt truy cập" hint={`${data.days} ngày qua. Ẩn danh: không lưu IP; người bật Do Not Track không được tính.`} />

      <div className="grid grid-cols-1 gap-6 sm:grid-cols-3">
        <Stat label="Lượt xem trang" value={num(data.views)} icon={<Eye className="h-4 w-4" />} />
        <Stat label="Người truy cập" value={num(data.visitors)} sub="Đếm theo trình duyệt" icon={<Users className="h-4 w-4" />} />
        <Stat label="Trang / người" value={perVisitor} icon={<Clock className="h-4 w-4" />} />
      </div>

      <div className={`${card} mt-6`}>
        <div className="mb-6 flex items-center justify-between">
          <h3 className="text-lg font-semibold text-zinc-800 dark:text-white">Theo ngày</h3>
          <div className="flex items-center gap-4 text-xs text-zinc-500">
            <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-primary/30" />Lượt xem</span>
            <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-brand" />Người truy cập</span>
          </div>
        </div>
        {data.views === 0 ? (
          <p className="py-16 text-center text-sm text-zinc-500">Chưa có lượt truy cập nào được ghi nhận. Số liệu bắt đầu từ khi bản cập nhật này chạy.</p>
        ) : (
          <div className="flex h-56 items-end gap-1">
            {data.daily.map(d => (
              <div key={d.date} className="group relative flex h-full flex-1 items-end" title={`${d.date}: ${d.views} lượt xem, ${d.visitors} người`}>
                <div className="relative w-full rounded-t-md bg-primary/25 transition-colors group-hover:bg-primary/40" style={{ height: `${(d.views / max) * 100}%` }}>
                  <div className="absolute inset-x-0 bottom-0 rounded-t-md bg-brand" style={{ height: d.views ? `${(d.visitors / d.views) * 100}%` : 0 }} />
                </div>
              </div>
            ))}
          </div>
        )}
        <div className="mt-2 flex justify-between text-[11px] text-zinc-400">
          <span>{data.daily[0]?.date}</span><span>{data.daily.at(-1)?.date}</span>
        </div>
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className={`${card} lg:col-span-2`}>
          <h3 className="mb-4 text-lg font-semibold text-zinc-800 dark:text-white">Trang được xem nhiều</h3>
          <BarList empty="Chưa có dữ liệu." rows={data.topPages.map(p => ({ label: p.path, value: p.views, sub: `${num(p.views)} · ${num(p.visitors)} người` }))} />
        </div>
        <div className="space-y-6">
          <div className={card}>
            <h3 className="mb-4 text-lg font-semibold text-zinc-800 dark:text-white">Nguồn truy cập</h3>
            <BarList empty="Chưa có lượt nào từ trang khác." rows={data.referrers.map(r => ({ label: sourceLabel(r.host), value: r.visits }))} />
          </div>
          <div className={card}>
            <h3 className="mb-4 text-lg font-semibold text-zinc-800 dark:text-white">Thiết bị</h3>
            {data.devices.length === 0 ? <p className="text-sm text-zinc-500">Chưa có dữ liệu.</p> : (
              <ul className="space-y-3">
                {data.devices.map(d => {
                  const meta = DEVICE[d.device] ?? { label: d.device, icon: <Monitor className="h-4 w-4" /> };
                  const pct = Math.round((d.views / totalDevices) * 100);
                  return (
                    <li key={d.device} className="flex items-center gap-3 text-sm">
                      <span className="text-zinc-400">{meta.icon}</span>
                      <span className="w-28 text-zinc-700 dark:text-slate-200">{meta.label}</span>
                      <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-zinc-100 dark:bg-white/10"><span className="block h-full rounded-full bg-brand" style={{ width: `${pct}%` }} /></span>
                      <span className="w-10 text-right tabular-nums text-zinc-500">{pct}%</span>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

/* ─── Revenue ──────────────────────────────────────────────────── */

export function RevenueSection({ data }: { data: RevenueAnalytics }) {
  const max = Math.max(1, ...data.monthly.map(m => m.shop + m.consultations));

  return (
    <section>
      <SectionTitle title="Doanh thu" hint="Tính trên đơn hàng đã thanh toán và buổi tư vấn đã xác nhận chuyển khoản, không tính khoản đã hoàn tiền. Đơn vị: VND." />

      <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Tổng doanh thu" value={vnd(data.gross)} sub={`Cửa hàng ${vnd(data.shop.gross)} · Tư vấn ${vnd(data.consultations.gross)}`} icon={<Wallet className="h-4 w-4" />} />
        <Stat label="Phí nền tảng" value={vnd(data.platformFee)} sub="Phần Lenote giữ lại" icon={<Landmark className="h-4 w-4" />} />
        <Stat label="Đã trả tác giả" value={vnd(data.paidOut)} sub={`Trên tổng ${vnd(data.creatorShare)} phần của tác giả`} icon={<Users className="h-4 w-4" />} />
        <Stat label="Còn phải trả" value={vnd(data.owed)} sub="Phần của tác giả chưa chi" icon={<Clock className="h-4 w-4" />} />
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className={`${card} lg:col-span-2`}>
          <div className="mb-6 flex items-center justify-between">
            <h3 className="text-lg font-semibold text-zinc-800 dark:text-white">Theo tháng</h3>
            <div className="flex items-center gap-4 text-xs text-zinc-500">
              <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-brand" />Cửa hàng</span>
              <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-violet-500" />Tư vấn</span>
            </div>
          </div>
          <div className="flex h-56 items-end gap-3">
            {data.monthly.map(m => {
              const total = m.shop + m.consultations;
              return (
                <div key={m.month} className="flex h-full flex-1 flex-col items-center justify-end gap-2" title={`${m.month}: ${vnd(total)} (phí ${vnd(m.fee)})`}>
                  <span className="text-[11px] tabular-nums text-zinc-500">{total ? shortVnd(total) : ''}</span>
                  <div className="flex w-full max-w-14 flex-col-reverse overflow-hidden rounded-t-lg" style={{ height: `${(total / max) * 100}%` }}>
                    <div className="bg-brand" style={{ height: total ? `${(m.shop / total) * 100}%` : 0 }} />
                    <div className="bg-violet-500" style={{ height: total ? `${(m.consultations / total) * 100}%` : 0 }} />
                  </div>
                  <span className="text-[11px] text-zinc-400">{m.month.slice(5)}/{m.month.slice(2, 4)}</span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="space-y-6">
          <div className={card}>
            <h3 className="mb-4 text-lg font-semibold text-zinc-800 dark:text-white">Sản phẩm bán chạy</h3>
            <BarList empty="Chưa có đơn hàng đã thanh toán." rows={data.topProducts.map(p => ({ label: p.title, value: p.gross, sub: `${p.sales} lượt · ${shortVnd(p.gross)}` }))} />
          </div>
          <div className={`${card} space-y-3 text-sm`}>
            <p className="flex items-center justify-between"><span className="inline-flex items-center gap-2 text-zinc-500"><Store className="h-4 w-4" />Đơn hàng đã thanh toán</span><span className="font-semibold tabular-nums text-zinc-800 dark:text-white">{num(data.shop.orders)}</span></p>
            <p className="flex items-center justify-between"><span className="inline-flex items-center gap-2 text-zinc-500"><CalendarClock className="h-4 w-4" />Buổi tư vấn có phí</span><span className="font-semibold tabular-nums text-zinc-800 dark:text-white">{num(data.consultations.sessions)}</span></p>
          </div>
        </div>
      </div>
    </section>
  );
}
