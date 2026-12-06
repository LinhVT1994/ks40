import { redirect } from 'next/navigation';
import { auth } from '@/auth';

/** Writers' Short pages: signed in, and allowed to write. */
export async function requireWriterPage() {
  const session = await auth();
  const user = session?.user as { id?: string; role?: string; canWrite?: boolean } | undefined;
  if (!user?.id) redirect('/login');
  if (user.role !== 'ADMIN' && !user.canWrite) redirect('/');
}
