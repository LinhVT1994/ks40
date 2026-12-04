import { redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { auth } from '@/auth';
import { db } from '@/lib/db';
import { getMyEarningsAction } from '@/features/consultations/actions/earnings';
import EarningsPanel from '@/features/consultations/components/EarningsPanel';

export const metadata: Metadata = {
  title: 'Thu nhập',
  robots: { index: false, follow: false },
};

export default async function EarningsPage() {
  const session = await auth();
  if (!session?.user?.id) redirect('/login?callbackUrl=/earnings');
  const user = await db.user.findUnique({ where: { id: session.user.id }, select: { canConsult: true, canSell: true, canWrite: true } });
  const data = await getMyEarningsAction();
  // Creators without the permission any more still see what they earned before.
  if (!data || (!user?.canConsult && !user?.canSell && !user?.canWrite && data.summary.earned === 0 && data.payouts.length === 0)) redirect('/');

  return (
    <div className="mx-auto px-4 md:px-8 py-10 w-full max-w-[1080px] animate-in fade-in duration-500">
      <p className="ui-eyebrow mb-4">Tư vấn, cửa hàng & ủng hộ</p>
      <h1 className="text-3xl font-display font-bold text-zinc-800 dark:text-white tracking-tight">Thu nhập</h1>
      <p className="text-zinc-500 mt-2 mb-8 text-sm leading-relaxed">Thu nhập từ buổi tư vấn, sản phẩm bạn bán và tiền bạn đọc ủng hộ: số đã nhận và số chờ chuyển.</p>
      <EarningsPanel data={data} />
    </div>
  );
}
