import Link from 'next/link';
import { redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { ArrowLeft } from 'lucide-react';
import { auth } from '@/auth';
import { db } from '@/lib/db';
import { getFeePercent, getPaymentAccount } from '@/features/consultations/server/core';
import ProductEditor from '@/features/shop/components/ProductEditor';
import { getVisibleCategories } from '@/features/shop/server/categories';

export const metadata: Metadata = { title: 'Thêm sản phẩm', robots: { index: false, follow: false } };

export default async function NewProductPage() {
  const session = await auth();
  if (!session?.user?.id) redirect('/login?callbackUrl=/shop/manage/new');
  const user = await db.user.findUnique({ where: { id: session.user.id }, select: { canSell: true } });
  if (!user?.canSell) redirect('/shop');
  const [account, feePercent, categories] = await Promise.all([getPaymentAccount(), getFeePercent(), getVisibleCategories()]);
  return (
    <div className="mx-auto px-4 md:px-8 py-8 w-full max-w-[1100px]">
      <Link href="/shop/manage" className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-500 hover:text-zinc-800 dark:hover:text-white"><ArrowLeft className="w-3.5 h-3.5" /> Cửa hàng của tôi</Link>
      <h1 className="mt-3 mb-6 text-2xl font-display font-bold text-zinc-800 dark:text-white">Thêm sản phẩm</h1>
      <ProductEditor initial={null} paymentReady={!!account} feePercent={feePercent} categories={categories} />
    </div>
  );
}
