import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { ArrowLeft } from 'lucide-react';
import { auth } from '@/auth';
import { getFeePercent } from '@/features/consultations/server/core';
import { getEditableProductAction } from '@/features/shop/actions/products';
import ProductEditor from '@/features/shop/components/ProductEditor';

export const metadata: Metadata = { title: 'Sửa sản phẩm', robots: { index: false, follow: false } };

export default async function EditProductPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) redirect('/login?callbackUrl=/shop/manage');
  const [data, feePercent] = await Promise.all([getEditableProductAction((await params).id), getFeePercent()]);
  if (!data) notFound();
  return (
    <div className="mx-auto px-4 md:px-8 py-8 w-full max-w-[1100px]">
      <Link href="/shop/manage" className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-500 hover:text-zinc-800 dark:hover:text-white"><ArrowLeft className="w-3.5 h-3.5" /> Cửa hàng của tôi</Link>
      <h1 className="mt-3 mb-6 text-2xl font-display font-bold text-zinc-800 dark:text-white truncate">{data.product.title}</h1>
      <ProductEditor key={data.product.id} initial={data.product} paymentReady={data.paymentReady} feePercent={feePercent} />
    </div>
  );
}
