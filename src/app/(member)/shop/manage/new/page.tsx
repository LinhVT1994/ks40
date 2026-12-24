import { redirect } from 'next/navigation';
import type { Metadata } from 'next';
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
    <div className="mx-auto px-4 md:px-8 py-8 w-full max-w-[1164px]">
      <ProductEditor initial={null} paymentReady={!!account} feePercent={feePercent} categories={categories} />
    </div>
  );
}
