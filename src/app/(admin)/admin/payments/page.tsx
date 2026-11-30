import AdminHeader from '@/features/admin/components/AdminHeader';
import PaymentsClient from '@/features/consultations/components/admin/PaymentsClient';
import { getAdminPaymentsAction, getPaymentAccountAdminAction, type PaymentQueue } from '@/features/consultations/actions/payment-admin';
import { getAdminEarningsAction } from '@/features/consultations/actions/earnings';
import type { PaymentsTab } from '@/features/consultations/components/admin/PaymentsClient';

const TABS: PaymentsTab[] = ['awaiting', 'refund', 'all', 'earnings'];

export default async function AdminPaymentsPage({ searchParams }: { searchParams: Promise<{ queue?: string; q?: string }> }) {
  const params = await searchParams;
  const queue = TABS.includes(params.queue as PaymentsTab) ? (params.queue as PaymentsTab) : 'awaiting';
  // Badge counts come from the queue query, so it runs on the earnings tab too (with the cheapest queue).
  const [account, data, earnings] = await Promise.all([
    getPaymentAccountAdminAction(),
    getAdminPaymentsAction({ queue: queue === 'earnings' ? 'refund' : (queue as PaymentQueue), q: params.q }),
    queue === 'earnings' ? getAdminEarningsAction() : null,
  ]);

  return (
    <>
      <AdminHeader breadcrumb={[{ label: 'Admin', href: '/admin/overview' }, { label: 'Thanh toán' }]} />
      <PaymentsClient account={account} queue={queue} q={params.q ?? ''} rows={data.rows} counts={data.counts} earnings={earnings} />
    </>
  );
}
