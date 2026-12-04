import AdminHeader from '@/features/admin/components/AdminHeader';
import { getAdminCategoriesAction } from '@/features/shop/actions/categories';
import CategoriesAdmin from '@/features/shop/components/admin/CategoriesAdmin';

export default async function AdminProductCategoriesPage() {
  const rows = await getAdminCategoriesAction();
  return (
    <>
      <AdminHeader breadcrumb={[{ label: 'Studio', href: '/admin/overview' }, { label: 'Sản phẩm', href: '/admin/products' }, { label: 'Danh mục' }]} />
      <CategoriesAdmin rows={rows} />
    </>
  );
}
