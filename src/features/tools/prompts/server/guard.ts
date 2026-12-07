import { redirect } from 'next/navigation';
import { auth } from '@/auth';

/** The contributor pages of the prompt library: any signed-in member; others go to sign in and come back. */
export async function requireMemberPage(back: string) {
  const session = await auth();
  if (!session?.user?.id) redirect(`/login?callbackUrl=${encodeURIComponent(back)}`);
  return session;
}
