import Link from 'next/link';
import { notFound } from 'next/navigation';
import AdminHeader from '@/features/admin/components/AdminHeader';
import BrainAtlas from '@/features/admin/components/brain/BrainAtlas';
import { OpenInBrain, PAGE, PrivacyNote } from '@/features/admin/components/brain/BrainAdminBits';
import { requireAdmin } from '@/lib/authorization';
import { brainOwner, loadAtlas, logBrainAccess } from '@/features/admin/server/brain';

export const metadata = { title: 'Bản đồ Brain' };

type Props = { searchParams: Promise<{ user?: string }> };

/** Studio → Brain → Bản đồ: every user's Brain as one WebGL map, or one user's in more detail (?user=). */
export default async function AdminBrainMapPage({ searchParams }: Props) {
  const admin = await requireAdmin();
  const { user } = await searchParams;
  const owner = user ? await brainOwner(user) : null;
  if (user && !owner) notFound();

  const { atlas, ms: serverMs } = await loadAtlas(owner?.id);
  await logBrainAccess({
    admin: { id: admin.id!, name: admin.name }, owner: owner ?? undefined, action: 'view',
    what: owner ? 'bản đồ' : 'bản đồ Brain toàn hệ thống', link: owner ? `/admin/brain/map?user=${owner.id}` : '/admin/brain/map',
  });
  const ownerName = owner ? owner.name ?? owner.email ?? 'Người dùng' : null;

  return (
    <>
      <AdminHeader breadcrumb={[
        { label: 'Studio', href: '/admin/overview' }, { label: 'Brain', href: '/admin/brain' },
        ...(owner ? [{ label: 'Bản đồ', href: '/admin/brain/map' }, { label: ownerName! }] : [{ label: 'Bản đồ' }]),
      ]} />
      <div className={PAGE}>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-zinc-800 dark:text-white font-display">{owner ? `Bản đồ Brain của ${ownerName}` : 'Bản đồ Brain toàn hệ thống'}</h1>
            <p className="mt-1 text-sm text-muted">
              Người dùng → dự án → phiên chat và memory, vẽ bằng WebGL. Chỉ có tên và số đếm, không có nội dung bản ghi. Máy chủ chuẩn bị trong {serverMs} ms.
            </p>
          </div>
          <div className="flex gap-2 text-sm">
            <OpenInBrain user={owner?.id} className="h-auto py-1.5" />
            {owner && <Link href={`/admin/brain/${owner.id}`} className="rounded-full border border-card-line px-3 py-1.5 font-medium text-ink hover:bg-ink/[0.05]">Dữ liệu của {ownerName}</Link>}
            {owner && <Link href="/admin/brain/map" className="rounded-full border border-card-line px-3 py-1.5 font-medium text-ink hover:bg-ink/[0.05]">Toàn hệ thống</Link>}
          </div>
        </div>
        <PrivacyNote />
        <BrainAtlas atlas={atlas} scopeUser={owner?.id ?? null} />
      </div>
    </>
  );
}
