import AdminHeader from '@/features/admin/components/AdminHeader';
import PaymentsClient from '@/features/consultations/components/admin/PaymentsClient';
import { getAdminPaymentsAction, getPaymentAccountAdminAction, type PaymentQueue } from '@/features/consultations/actions/payment-admin';
import { getAdminEarningsAction } from '@/features/consultations/actions/earnings';
import type { PaymentsTab } from '@/features/consultations/components/admin/PaymentsClient';
import { getAdminOrdersAction } from '@/features/shop/actions/admin';
import { getAdminDonationsAction } from '@/features/donations/actions/admin';
import { getAdminNotesOrdersAction } from '@/features/notes/premium/admin';

const TABS: PaymentsTab[] = ['awaiting', 'refund', 'all', 'orders', 'donations', 'notes', 'earnings'];

export default async function AdminPaymentsPage({ searchParams }: { searchParams: Promise<{ queue?: string; q?: string; orders?: string; donations?: string; notes?: string }> }) {
  const params = await searchParams;
  const queue = TABS.includes(params.queue as PaymentsTab) ? (params.queue as PaymentsTab) : 'awaiting';
  // Badge counts come from the queue query, so it runs on the earnings tab too (with the cheapest queue).
  const orderQueue = params.orders === 'all' ? 'all' : 'awaiting';
  const donationQueue = params.donations === 'all' ? 'all' : 'awaiting';
  const notesQueue = params.notes === 'all' ? 'all' : 'awaiting';
  const [account, data, earnings, orders, donations, notes] = await Promise.all([
    getPaymentAccountAdminAction(),
    getAdminPaymentsAction({ queue: queue === 'earnings' || queue === 'orders' || queue === 'donations' || queue === 'notes' ? 'refund' : (queue as PaymentQueue), q: params.q }),
    queue === 'earnings' ? getAdminEarningsAction() : null,
    getAdminOrdersAction({ queue: orderQueue, q: queue === 'orders' ? params.q : undefined }),
    getAdminDonationsAction({ queue: donationQueue, q: queue === 'donations' ? params.q : undefined }),
    getAdminNotesOrdersAction({ queue: notesQueue, q: queue === 'notes' ? params.q : undefined }),
  ]);

  return (
    <>
      <AdminHeader breadcrumb={[{ label: 'Studio', href: '/admin/overview' }, { label: 'Thanh toán' }]} />
      <PaymentsClient account={account} queue={queue} q={params.q ?? ''} rows={data.rows} counts={data.counts} earnings={earnings} orders={{ queue: orderQueue, rows: queue === 'orders' ? orders.rows : [], awaitingCount: orders.awaitingCount }} donations={{ queue: donationQueue, rows: queue === 'donations' ? donations.rows : [], awaitingCount: donations.awaitingCount }} notes={{ queue: notesQueue, rows: queue === 'notes' ? notes.rows : [], awaitingCount: notes.awaitingCount }} />
    </>
  );
}
