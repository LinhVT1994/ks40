import { notFound, redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { auth } from '@/auth';
import { getFeePercent } from '@/features/consultations/server/core';
import { getEditableProductAction } from '@/features/shop/actions/products';
import ProductEditor from '@/features/shop/components/ProductEditor';
import { getAllCategories } from '@/features/shop/server/categories';

export const metadata: Metadata = { title: 'Sửa sản phẩm', robots: { index: false, follow: false } };

export default async function EditProductPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ step?: string }> }) {
  const session = await auth();
  if (!session?.user) redirect('/login?callbackUrl=/shop/manage');
  const [data, feePercent, all] = await Promise.all([getEditableProductAction((await params).id), getFeePercent(), getAllCategories()]);
  if (!data) notFound();
  // Visible categories, plus the product's own one if an admin has since hidden it.
  const categories = all.filter(c => !c.hidden || c.slug === data.product.category).map(({ slug, label, color }) => ({ slug, label, color }));
  if (!categories.some(c => c.slug === data.product.category)) categories.push({ slug: data.product.category, label: 'Khác', color: 'zinc' });
  const step = Number((await searchParams).step) || 1;
  return (
    <div className="mx-auto px-4 md:px-8 py-8 w-full max-w-[1164px]">
      <ProductEditor key={data.product.id} initial={data.product} initialStep={step} paymentReady={data.paymentReady} feePercent={feePercent} categories={categories} />
    </div>
  );
}
