import AdminHeader from '@/features/admin/components/AdminHeader';
import { getAdminProductsAction } from '@/features/shop/actions/admin';
import ProductsAdmin from '@/features/shop/components/admin/ProductsAdmin';

export default async function AdminProductsPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q = '' } = await searchParams;
  const rows = await getAdminProductsAction(q);
  return (
    <>
      <AdminHeader breadcrumb={[{ label: 'Studio', href: '/admin/overview' }, { label: 'Sản phẩm' }]} />
      <ProductsAdmin rows={rows} q={q} />
    </>
  );
}
