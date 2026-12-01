import { redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { auth } from '@/auth';
import { getCartAction } from '@/features/shop/actions/cart';
import CartClient from '@/features/shop/components/CartClient';

export const metadata: Metadata = { title: 'Giỏ hàng', robots: { index: false, follow: false } };

export default async function CartPage() {
  const session = await auth();
  if (!session?.user) redirect('/login?callbackUrl=/cart');
  const lines = await getCartAction();
  return (
    <div className="mx-auto px-4 md:px-8 py-10 w-full max-w-[1000px] animate-in fade-in duration-500">
      <p className="ui-eyebrow mb-4">Cửa hàng</p>
      <h1 className="text-3xl font-display font-bold text-zinc-800 dark:text-white tracking-tight mb-8">Giỏ hàng</h1>
      <CartClient initial={lines} />
    </div>
  );
}
