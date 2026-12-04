import { redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { auth } from '@/auth';
import { getMyOrdersAction } from '@/features/shop/actions/cart';
import OrdersClient from '@/features/shop/components/OrdersClient';

export const metadata: Metadata = { title: 'Đơn hàng', robots: { index: false, follow: false } };

export default async function OrdersPage() {
  const session = await auth();
  if (!session?.user) redirect('/login?callbackUrl=/orders');
  const orders = await getMyOrdersAction();
  return (
    <div className="mx-auto px-4 md:px-8 py-10 w-full max-w-[1080px] animate-in fade-in duration-500">
      <p className="ui-eyebrow mb-4">Cửa hàng</p>
      <h1 className="text-3xl font-display font-bold text-zinc-800 dark:text-white tracking-tight">Đơn hàng</h1>
      <p className="text-zinc-500 mt-2 mb-8 text-sm">Sản phẩm đã thanh toán tải về được trong trang của từng sản phẩm.</p>
      <OrdersClient orders={orders} />
    </div>
  );
}
