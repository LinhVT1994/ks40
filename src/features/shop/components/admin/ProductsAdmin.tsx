'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Eye, EyeOff, FolderTree, Loader2, Search } from 'lucide-react';
import { toast } from 'sonner';
import { setProductHiddenAction, type AdminProductRow } from '../../actions/admin';
import { formatVnd } from '@/features/consultations/lib/payment';
import { fieldClass } from '@/features/consultations/components/dialog-ui';
import { cn } from '@/lib/utils';

const STATUS: Record<AdminProductRow['status'], [string, string]> = {
  PUBLISHED: ['Đang bán', 'bg-emerald-50 text-emerald-700'],
  DRAFT: ['Bản nháp', 'bg-zinc-100 text-zinc-600'],
  HIDDEN: ['Đã ẩn', 'bg-rose-50 text-rose-700'],
};

function Toggle({ p }: { p: AdminProductRow }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const hide = p.status !== 'HIDDEN';
  const run = () => {
    if (!confirm(hide ? `Ẩn “${p.title}” khỏi cửa hàng? Người đã mua vẫn tải được.` : `Mở lại “${p.title}”? Sản phẩm về bản nháp để người bán đăng lại.`)) return;
    startTransition(async () => {
      const res = await setProductHiddenAction(p.id, hide);
      if (!res.success) { toast.error(res.error); return; }
      toast.success(hide ? 'Đã ẩn sản phẩm' : 'Đã mở lại sản phẩm');
      router.refresh();
    });
  };
  if (isPending) return <Loader2 className="w-4 h-4 animate-spin text-zinc-400" />;
  return (
    <button type="button" onClick={run} className={cn('inline-flex items-center gap-1 h-8 px-2.5 rounded-lg text-xs font-semibold whitespace-nowrap border',
      hide ? 'border-zinc-300 text-zinc-600 hover:text-rose-600 hover:border-rose-300 dark:border-white/10' : 'border-primary/30 text-primary')}>
      {hide ? <><EyeOff className="w-3.5 h-3.5" /> Ẩn</> : <><Eye className="w-3.5 h-3.5" /> Mở lại</>}
    </button>
  );
}

export default function ProductsAdmin({ rows, q }: { rows: AdminProductRow[]; q: string }) {
  const router = useRouter();
  const [search, setSearch] = useState(q);
  return (
    <div className="mx-auto w-full max-w-[1400px] flex-1 p-4 md:p-6 lg:p-8 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold font-display">Sản phẩm cửa hàng</h1>
          <p className="text-sm text-zinc-500 mt-1">Sản phẩm do người bán đăng. Ẩn sản phẩm vi phạm; cấp quyền bán trong Người dùng → Chỉnh sửa.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
        <Link href="/admin/products/categories" className="ui-button ui-button-secondary h-9"><FolderTree className="w-4 h-4" /> Danh mục</Link>
        <form onSubmit={e => { e.preventDefault(); router.replace(`/admin/products${search.trim() ? `?q=${encodeURIComponent(search.trim())}` : ''}`); }} className="relative">
          <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Tên sản phẩm hoặc người bán" aria-label="Tìm sản phẩm" className={cn(fieldClass, 'h-9 w-64 pl-9')} />
        </form>
        </div>
      </div>
      <section className="rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-white/[0.02] overflow-hidden">
        {rows.length === 0 ? (
          <p className="py-14 text-center text-sm text-zinc-500">Chưa có sản phẩm nào.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-[11px] uppercase tracking-wider text-zinc-500 border-b border-zinc-100 dark:border-white/5">
                  <th className="px-4 py-2.5 font-semibold">Sản phẩm</th>
                  <th className="px-4 py-2.5 font-semibold">Người bán</th>
                  <th className="px-4 py-2.5 font-semibold text-right">Giá</th>
                  <th className="px-4 py-2.5 font-semibold text-right">Lượt bán</th>
                  <th className="px-4 py-2.5 font-semibold">Trạng thái</th>
                  <th className="px-4 py-2.5" />
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-white/5">
                {rows.map(p => {
                  const [label, cls] = STATUS[p.status];
                  return (
                    <tr key={p.id}>
                      <td className="px-4 py-3"><Link href={`/shop/${p.slug}`} className="font-medium text-zinc-800 dark:text-white hover:text-primary">{p.title}</Link></td>
                      <td className="px-4 py-3"><p className="text-zinc-700 dark:text-slate-200">{p.seller.name}</p><p className="text-xs text-zinc-500">{p.seller.email}</p></td>
                      <td className="px-4 py-3 text-right tabular-nums whitespace-nowrap">{p.price > 0 ? formatVnd(p.price) : 'Miễn phí'}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{p.sales}</td>
                      <td className="px-4 py-3"><span className={cn('inline-block text-[10px] font-bold uppercase tracking-wider px-2 py-1 rounded-md dark:bg-white/5', cls)}>{label}</span></td>
                      <td className="px-4 py-3 text-right"><Toggle p={p} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
