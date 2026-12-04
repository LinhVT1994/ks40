import Link from 'next/link';
import { redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { Plus } from 'lucide-react';
import { auth } from '@/auth';
import { getMyProductsAction } from '@/features/shop/actions/products';
import MyProductList from '@/features/shop/components/MyProductList';
import EmptyState from '@/components/shared/EmptyState';

export const metadata: Metadata = { title: 'Cửa hàng của tôi', robots: { index: false, follow: false } };

export default async function ManageShopPage() {
  const session = await auth();
  if (!session?.user) redirect('/login?callbackUrl=/shop/manage');
  const data = await getMyProductsAction();
  if (!data || (!data.canSell && data.products.length === 0)) redirect('/shop');

  return (
    <div className="mx-auto px-4 md:px-8 py-10 w-full max-w-[1000px] animate-in fade-in duration-500">
      <div className="flex flex-wrap items-end justify-between gap-4 mb-8">
        <div>
          <p className="ui-eyebrow mb-4">Cửa hàng</p>
          <h1 className="text-3xl font-display font-bold text-zinc-800 dark:text-white tracking-tight">Cửa hàng của tôi</h1>
          <p className="text-zinc-500 mt-2 text-sm">Sản phẩm bạn bán. Thu nhập từ các lượt bán nằm trong <Link href="/earnings" className="text-primary hover:underline">Thu nhập</Link>.</p>
        </div>
        {data.canSell && <Link href="/shop/manage/new" className="ui-button"><Plus className="w-4 h-4" /> Thêm sản phẩm</Link>}
      </div>
      {!data.canSell && <p className="mb-4 text-[11px] rounded-lg px-3 py-2 bg-amber-50 text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">Quyền bán sản phẩm của bạn đã bị tắt; sản phẩm đang ẩn khỏi cửa hàng. Người đã mua vẫn tải được.</p>}

      {data.products.length === 0 ? (
        <EmptyState art="shop" title="Bạn chưa có sản phẩm nào" description="Đăng plugin, template hoặc script đầu tiên để bán trên Lenote."
          action={<Link href="/shop/manage/new" className="ui-pill ui-pill-primary"><Plus className="w-4 h-4" /> Tạo sản phẩm đầu tiên</Link>} />
      ) : (
        <MyProductList products={data.products} />
      )}
    </div>
  );
}
