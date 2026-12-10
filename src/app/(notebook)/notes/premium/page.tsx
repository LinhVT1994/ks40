import type { Metadata } from 'next';
import { auth } from '@/auth';
import { notesLinks, signinHref } from '@/features/notes/links';
import { getNotesPlan, pendingNotesOrder } from '@/features/notes/premium/server';
import PremiumPlans from '@/features/notes/premium/PremiumPlans';

export const metadata: Metadata = { title: 'Sổ note Premium' };

/**
 * Sổ note Premium: Free against Premium, the two plans, and (once one is picked) the transfer to pay for it, as a
 * donation is paid. An order still waiting for the member's transfer opens straight on its payment.
 */
export default async function NotesPremiumPage() {
  const [session, links, login] = await Promise.all([auth(), notesLinks(), signinHref('/premium')]);
  const userId = session?.user?.id;
  if (!userId) return <PremiumPlans base={links.base} login={login} plan={null} pending={null} />;
  const [plan, pending] = await Promise.all([getNotesPlan(userId), pendingNotesOrder(userId)]);
  return <PremiumPlans base={links.base} login={login} plan={plan} pending={pending} />;
}
